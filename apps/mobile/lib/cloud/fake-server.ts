import type { HttpFetch } from '../brokers';

/** A stand-in for the Supabase project, for tests only. It follows the same rules as supabase/schema.sql:
 *  members read, owners and members write, viewers only read, invites work once. */
export class FakeCloud {
  users = new Map<string, { id: string; email: string; name: string; data?: Record<string, unknown> }>();
  codes = new Map<string, { userId: string; challenge?: string }>();
  tokens = new Map<string, string>();
  refresh = new Map<string, string>();
  vaults = new Map<string, { id: string; name: string; key_salt: string; key_wrap: string; key_rounds: number }>();
  members: { vault_id: string; user_id: string; role: string; email: string; name: string; joined_at: string }[] = [];
  invites = new Map<string, { vault: string; role: string; used: string | null }>();
  rows = new Map<string, { vault_id: string; kind: string; id: string; body: string; deleted: boolean; seq: number }>();
  seq = 0;
  n = 0;
  /** SplitMoney groups: who is in which, join links, sealed rows. */
  splitGroups = new Set<string>();
  splitMembers: { group_id: string; user_id: string }[] = [];
  splitInvites = new Map<string, { group: string; uses: number; max: number }>();
  splitRows = new Map<string, { group_id: string; kind: string; id: string; body: string; deleted: boolean; seq: number }>();
  calls: string[] = [];
  offline = false;

  /** What the Google page would do: hand back a one-time code for this person. */
  signIn(email: string, name = email): string {
    const id = `user-${email}`;
    this.users.set(id, { ...this.users.get(id), id, email, name });
    const code = `code-${++this.n}`;
    this.codes.set(code, { userId: id });
    return code;
  }

  private session(userId: string) {
    const access = `at-${++this.n}`;
    const refresh = `rt-${++this.n}`;
    this.tokens.set(access, userId);
    this.refresh.set(refresh, userId);
    const u = this.users.get(userId)!;
    return { access_token: access, refresh_token: refresh, expires_in: 3600, user: { id: u.id, email: u.email, user_metadata: { full_name: u.name } } };
  }

  private inSplit(group: string, user: string): boolean {
    return this.splitMembers.some((m) => m.group_id === group && m.user_id === user);
  }

  private role(vault: string, user: string): string | undefined {
    return this.members.find((m) => m.vault_id === vault && m.user_id === user)?.role;
  }

  http: HttpFetch = async (url, init = {}) => {
    if (this.offline) throw new Error('Network request failed');
    const u = new URL(url);
    const method = init.method ?? 'GET';
    this.calls.push(`${method} ${u.pathname}`);
    const body = init.body ? (JSON.parse(init.body) as unknown) : undefined;
    const reply = (status: number, json: unknown) => ({ ok: status < 300, status, json: async () => json, text: async () => JSON.stringify(json) });
    const q = (k: string) => (u.searchParams.get(k) ?? '').replace(/^(eq|gt)\./, '');

    if (u.pathname === '/auth/v1/token') {
      const b = body as { auth_code?: string; code_verifier?: string; refresh_token?: string };
      if (u.searchParams.get('grant_type') === 'pkce') {
        const c = this.codes.get(b.auth_code ?? '');
        if (!c || !b.code_verifier) return reply(400, { error_description: 'invalid flow state' });
        this.codes.delete(b.auth_code!);
        return reply(200, this.session(c.userId));
      }
      const user = this.refresh.get(b.refresh_token ?? '');
      if (!user) return reply(400, { error_description: 'Invalid Refresh Token' });
      this.refresh.delete(b.refresh_token!);
      return reply(200, this.session(user));
    }
    if (u.pathname === '/auth/v1/logout') return reply(204, null);

    const me = this.tokens.get((init.headers?.Authorization ?? '').replace('Bearer ', ''));
    if (!me) return reply(401, { code: 'PGRST301', message: 'JWT expired' });
    const user = this.users.get(me)!;
    if (u.pathname === '/auth/v1/user') {
      if (method === 'PUT') user.data = { ...user.data, ...(body as { data: Record<string, unknown> }).data };
      return reply(200, { id: me, user_metadata: { full_name: user.name, ...user.data } });
    }
    const path = u.pathname.replace('/rest/v1/', '');

    if (path === 'rpc/create_vault') {
      const b = body as { p_name: string; p_key_salt: string; p_key_wrap: string; p_key_rounds: number };
      const id = `vault-${++this.n}`;
      this.vaults.set(id, { id, name: b.p_name, key_salt: b.p_key_salt, key_wrap: b.p_key_wrap, key_rounds: b.p_key_rounds });
      this.members.push({ vault_id: id, user_id: me, role: 'owner', email: user.email, name: user.name, joined_at: `t${++this.n}` });
      return reply(200, id);
    }
    if (path === 'rpc/create_invite') {
      const b = body as { p_vault: string; p_role: string };
      if (this.role(b.p_vault, me) !== 'owner') return reply(403, { code: '42501', message: 'Only the owner can invite.' });
      const t = `invite-${++this.n}`;
      this.invites.set(t, { vault: b.p_vault, role: b.p_role, used: null });
      return reply(200, t);
    }
    if (path === 'rpc/set_vault_lock') {
      const b = body as { p_vault: string; p_key_salt: string; p_key_wrap: string; p_key_rounds: number };
      const v = this.vaults.get(b.p_vault);
      if (!v || this.role(b.p_vault, me) !== 'owner') return reply(403, { code: '42501', message: 'Only the owner can change the passphrase.' });
      Object.assign(v, { key_salt: b.p_key_salt, key_wrap: b.p_key_wrap, key_rounds: b.p_key_rounds });
      return reply(204, null);
    }
    if (path === 'rpc/join_vault') {
      const inv = this.invites.get((body as { p_token: string }).p_token);
      if (!inv || (inv.used && inv.used !== me)) return reply(400, { code: 'P0001', message: 'This invite is used or expired. Ask for a new one.' });
      if (!this.role(inv.vault, me)) {
        this.members.push({ vault_id: inv.vault, user_id: me, role: inv.role, email: user.email, name: user.name, joined_at: `t${++this.n}` });
        inv.used = me;
      }
      return reply(200, inv.vault);
    }
    if (path === 'vault_members') {
      const vault = q('vault_id');
      const who = q('user_id');
      if (method === 'GET' && !vault)
        return reply(
          200,
          this.members.filter((m) => m.user_id === me).map((m) => ({ role: m.role, vaults: this.vaults.get(m.vault_id) })),
        );
      if (method === 'GET') return reply(200, this.role(vault, me) ? this.members.filter((m) => m.vault_id === vault) : []);
      const target = this.members.find((m) => m.vault_id === vault && m.user_id === who);
      const owner = this.role(vault, me) === 'owner';
      if (method === 'DELETE') {
        if (target && target.role !== 'owner' && (owner || who === me)) this.members = this.members.filter((m) => m !== target);
        return reply(204, null);
      }
      if (method === 'PATCH') {
        if (target && owner && target.role !== 'owner') target.role = (body as { role: string }).role;
        return reply(204, null);
      }
    }
    if (path === 'rpc/create_split_group') {
      const id = (body as { p_id: string }).p_id;
      if (this.splitGroups.has(id)) return this.inSplit(id, me) ? reply(200, id) : reply(403, { code: '42501', message: 'This group already exists. Join it with a link.' });
      this.splitGroups.add(id);
      this.splitMembers.push({ group_id: id, user_id: me });
      return reply(200, id);
    }
    if (path === 'rpc/create_split_invite') {
      const g = (body as { p_group: string }).p_group;
      if (!this.inSplit(g, me)) return reply(403, { code: '42501', message: 'You are not in this group.' });
      const t = `split-invite-${++this.n}`;
      this.splitInvites.set(t, { group: g, uses: 0, max: 50 });
      return reply(200, t);
    }
    if (path === 'rpc/join_split_group') {
      const inv = this.splitInvites.get((body as { p_token: string }).p_token);
      if (!inv) return reply(400, { code: 'P0001', message: 'This link has expired. Ask for a new one.' });
      if (this.inSplit(inv.group, me)) return reply(200, inv.group);
      if (inv.uses >= inv.max) return reply(400, { code: 'P0001', message: 'This link was used too many times. Ask for a new one.' });
      this.splitMembers.push({ group_id: inv.group, user_id: me });
      inv.uses++;
      return reply(200, inv.group);
    }
    if (path === 'split_members' && method === 'DELETE') {
      const g = q('group_id');
      if (q('user_id') === me) this.splitMembers = this.splitMembers.filter((m) => !(m.group_id === g && m.user_id === me));
      return reply(204, null);
    }
    if (path === 'split_records' && method === 'GET') {
      const g = q('group_id');
      if (!this.inSplit(g, me)) return reply(200, []);
      const after = Number(q('seq'));
      const limit = Number(u.searchParams.get('limit'));
      return reply(
        200,
        [...this.splitRows.values()]
          .filter((r) => r.group_id === g && r.seq > after)
          .sort((a, b) => a.seq - b.seq)
          .slice(0, limit),
      );
    }
    if (path === 'split_records' && method === 'POST') {
      const list = body as { group_id: string; kind: string; id: string; body: string; deleted: boolean }[];
      if (list.some((r) => !this.inSplit(r.group_id, me))) return reply(403, { code: '42501', message: 'new row violates row-level security policy' });
      for (const r of list) this.splitRows.set(`${r.group_id}|${r.kind}|${r.id}`, { ...r, seq: ++this.seq });
      return reply(201, null);
    }
    if (path === 'records' && method === 'GET') {
      const vault = q('vault_id');
      if (!this.role(vault, me)) return reply(200, []);
      const after = Number(q('seq'));
      const limit = Number(u.searchParams.get('limit'));
      return reply(
        200,
        [...this.rows.values()]
          .filter((r) => r.vault_id === vault && r.seq > after)
          .sort((a, b) => a.seq - b.seq)
          .slice(0, limit),
      );
    }
    if (path === 'records' && method === 'POST') {
      const list = body as { vault_id: string; kind: string; id: string; body: string; deleted: boolean }[];
      for (const r of list) {
        const role = this.role(r.vault_id, me);
        if (role !== 'owner' && role !== 'member') return reply(403, { code: '42501', message: 'new row violates row-level security policy' });
      }
      for (const r of list) this.rows.set(`${r.vault_id}|${r.kind}|${r.id}`, { ...r, seq: ++this.seq });
      return reply(201, null);
    }
    return reply(404, { message: `no route ${method} ${path}` });
  };
}
