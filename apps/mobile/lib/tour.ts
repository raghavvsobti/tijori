import { PLAY_BUILD } from './distribution';
import type { IconName, Tone } from './theme';

/** The words of the tour, the guide and the Home tips. Screens only draw what is listed here. */

export const TOUR_SEEN_KEY = 'tourSeen';
export const TIPS_SEEN_KEY = 'tipsSeen';
export const TIPS_OFF_KEY = 'tipsOff';

export type TourArt = 'welcome' | 'capture' | 'home' | 'dock' | 'cards' | 'plan' | 'grow' | 'markets' | 'widgets' | 'safe';

export interface TourSlide {
  id: TourArt;
  eyebrow: string;
  title: string;
  body: string;
  points: { icon: IconName; tone: Tone; text: string }[];
}

export const TOUR: TourSlide[] = [
  {
    id: 'welcome',
    eyebrow: 'Welcome',
    title: 'Your money, in one safe',
    body: PLAY_BUILD ? 'Tijori keeps your records on this phone, with optional sync and AI features.' : 'Tijori keeps every account, card, bill and investment in one place. All of it stays on this phone.',
    points: [
      { icon: 'sms', tone: 'green', text: PLAY_BUILD ? 'Paste a bank alert or import a statement' : 'Reads bank SMS, so spends log themselves' },
      { icon: 'lock', tone: 'blue', text: PLAY_BUILD ? 'No SMS inbox access' : 'No account, no server, no upload' },
      { icon: 'check', tone: 'orange', text: 'You approve what gets saved' },
    ],
  },
  {
    id: 'capture',
    eyebrow: 'Step 1',
    title: PLAY_BUILD ? 'Add a spend' : 'Spends log themselves',
    body: PLAY_BUILD ? 'Paste a bank alert in Add expense or income, then review the fields before saving.' : 'A bank SMS arrives. Tijori reads the amount, the shop and the account, then asks you for a category.',
    points: [
      { icon: 'tag', tone: 'orange', text: 'Pick a category with one tap' },
      { icon: 'check', tone: 'green', text: 'Turn on Always use to teach it for next time' },
      { icon: 'plus', tone: 'blue', text: 'Tap + on Home for cash or anything with no SMS' },
    ],
  },
  {
    id: 'home',
    eyebrow: 'Step 2',
    title: 'Home tells you where you stand',
    body: 'Net worth per currency, what is safe to spend today, and what is due next.',
    points: [
      { icon: 'calendar', tone: 'purple', text: 'Tap Safe to spend to see every spend of today' },
      { icon: 'eye', tone: 'gray', text: 'The eye hides every amount in one tap' },
      { icon: 'bell', tone: 'red', text: 'The bell keeps every alert Tijori sent' },
    ],
  },
  {
    id: 'dock',
    eyebrow: 'Step 3',
    title: 'Five things in the dock',
    body: 'Home, your three most used pages, and More. The dock learns from what you open.',
    points: [
      { icon: 'more', tone: 'blue', text: 'More holds every other page' },
      { icon: 'pin', tone: 'orange', text: 'Pin a page in More to keep it in the dock' },
      { icon: 'transfer', tone: 'green', text: 'Swipe left or right to move between pages' },
    ],
  },
  {
    id: 'cards',
    eyebrow: 'Step 4',
    title: 'Cards and their bills',
    body: 'Each credit card shows what you owe, the limit left and the due date.',
    points: [
      { icon: 'check', tone: 'green', text: PLAY_BUILD ? 'Record bill payments in Credit cards' : 'A bill payment SMS lowers the card and the bank together' },
      { icon: 'card', tone: 'purple', text: 'Give every card its own colour and pattern' },
      { icon: 'bell', tone: 'red', text: 'A reminder comes before each due date' },
    ],
  },
  {
    id: 'plan',
    eyebrow: 'Step 5',
    title: 'Plan the month',
    body: 'Set a limit for each kind of spending. Tijori warns you before you cross it.',
    points: [
      { icon: 'budget', tone: 'orange', text: 'Budgets for each category' },
      { icon: 'bills', tone: 'blue', text: 'Bills and subscriptions with due dates' },
      { icon: 'target', tone: 'green', text: 'Savings goals with a monthly plan' },
    ],
  },
  {
    id: 'grow',
    eyebrow: 'Step 6',
    title: 'Watch it grow',
    body: 'Shares, funds, deposits, gold and property add up to one net worth, with a trend line.',
    points: [
      { icon: 'income', tone: 'green', text: 'Live prices for shares, funds, gold and silver' },
      { icon: 'wealth', tone: 'teal', text: 'Net worth counts what you own and what you owe' },
      { icon: 'givetake', tone: 'purple', text: 'Byaaz tracks money you lent at interest' },
    ],
  },
  {
    id: 'markets',
    eyebrow: 'Step 7',
    title: 'Markets behind the wall',
    body: 'On Home, swipe right or tap the Tijori logo. A drawer opens with live rates.',
    points: [
      { icon: 'transfer', tone: 'blue', text: 'AED to rupee, with a converter' },
      { icon: 'metal', tone: 'orange', text: 'Gold and silver per 10 grams, Dubai and Chandigarh' },
      { icon: 'insights', tone: 'green', text: 'Follow any share from India, UAE or the US' },
    ],
  },
  {
    id: 'widgets',
    eyebrow: 'Step 8',
    title: 'On your home screen',
    body: 'Three widgets show your numbers before you open the app.',
    points: [
      { icon: 'cash', tone: 'green', text: 'Spent today, and what is safe to spend' },
      { icon: 'card', tone: 'purple', text: 'Cards: limit left, owed and next due date' },
      { icon: 'phone', tone: 'blue', text: 'Long press the home screen, Widgets, then Tijori' },
    ],
  },
  {
    id: 'safe',
    eyebrow: 'Last step',
    title: 'Locked and backed up',
    body: 'The safe opens with your fingerprint. A backup file keeps your data when you change phones.',
    points: [
      { icon: 'fingerprint', tone: 'green', text: 'App lock with fingerprint or phone PIN' },
      { icon: 'backup', tone: 'blue', text: 'Backup and restore from Settings' },
      { icon: 'sun', tone: 'orange', text: 'Themes for every day and every festival' },
    ],
  },
];

export interface GuideTopic {
  id: string;
  title: string;
  icon: IconName;
  tone: Tone;
  /** One line on what it is for. */
  about: string;
  steps: string[];
  /** Where the Open button goes. */
  href?: string;
  /** Opens the markets drawer in place of a page. */
  markets?: boolean;
  open?: string;
}

export interface GuideSection {
  id: string;
  title: string;
  topics: GuideTopic[];
}

const ALL_GUIDE: GuideSection[] = [
  {
    id: 'daily',
    title: 'Every day',
    topics: [
      {
        id: 'sms',
        title: PLAY_BUILD ? 'Paste a bank alert' : 'Spends from bank SMS',
        icon: 'sms',
        tone: 'green',
        about: PLAY_BUILD ? 'Tijori fills fields from the messages you paste.' : 'Tijori reads messages from the banks you picked and turns them into entries.',
        steps: PLAY_BUILD ? ['Copy one bank alert.', 'Open Add expense or income, tap Paste, and review the fields.', 'Confirm the account, amount and category before saving.'] : ['Give SMS access in Settings.', 'Spend with your card or account as usual.', 'Tap the alert, pick a category, and save.', 'Turn on Always use so the same shop saves on its own next time.'],
        href: PLAY_BUILD ? '/add-log' : '/settings',
        open: PLAY_BUILD ? 'Add an entry' : 'Open Settings',
      },
      {
        id: 'add',
        title: 'Add an entry by hand',
        icon: 'plus',
        tone: 'blue',
        about: 'For cash, a friend paying you back, or anything with no SMS.',
        steps: ['Tap + on Home.', 'Pick expense, income or transfer.', 'Enter the amount, account, category and date.', 'Save. The account balance updates at once.'],
        href: '/add-log',
        open: 'Add an entry',
      },
      {
        id: 'activity',
        title: 'See, edit or delete entries',
        icon: 'activity',
        tone: 'purple',
        about: 'Activity lists every entry, newest first, with the balance after each one.',
        steps: ['Open Activity from the dock or More.', 'Use the filters for account, kind or dates.', 'Tap an entry to edit its amount, category, date or note.', 'Tap a row, then Delete, to remove it. Undo shows for a few seconds.'],
        href: '/activity',
        open: 'Open Activity',
      },
      {
        id: 'search',
        title: 'Find any entry',
        icon: 'search',
        tone: 'gray',
        about: 'Search by shop, note, category, account or amount.',
        steps: ['Open Search from Activity.', 'Type a name such as Carrefour.', 'Type 142 for an exact amount, or >500 for bigger spends.'],
        href: '/search',
        open: 'Open Search',
      },
      {
        id: 'safe',
        title: 'Safe to spend today',
        icon: 'cash',
        tone: 'green',
        about: 'What is left for today after bills, budgets and the days left in the month.',
        steps: ['Look at the Safe to spend card on Home.', 'Tap it to see every spend of today.', 'Red means today went over.'],
        href: '/calendar',
        open: 'Open calendar',
      },
      {
        id: 'score',
        title: 'Tijori Score',
        icon: 'target',
        tone: 'green',
        about: 'One number out of 100 for how your money is going, with the reason for each part.',
        steps: ['Tap the score card on Home.', 'Four parts make it: saving, budgets, steady days and cushion.', 'Each part shows one thing to do next.', 'Milestones tick off as you reach them.'],
        href: '/score',
        open: 'Open Tijori Score',
      },
      {
        id: 'calendar',
        title: 'Spending calendar',
        icon: 'calendar',
        tone: 'purple',
        about: 'Each day is tinted by how much moved, compared with a normal day.',
        steps: ['Tap a day to see its entries.', 'Add a note to a day, for example Trip to Abu Dhabi.', 'Change the colours in Settings, Calendar colors.'],
        href: '/calendar',
        open: 'Open calendar',
      },
      {
        id: 'recap',
        title: 'Recap of the day, week and month',
        icon: 'book',
        tone: 'orange',
        about: 'What you spent, what came in, where it went and what is due next.',
        steps: ["Tap Today's recap on Home.", 'Switch between day, week and month.'],
        href: '/recap',
        open: 'Open Recap',
      },
      {
        id: 'inbox',
        title: 'Alerts and the bell',
        icon: 'bell',
        tone: 'red',
        about: 'Every notification Tijori sent stays in one list.',
        steps: ['Tap the bell on Home.', 'Tap an alert to jump to its page.', 'Pick which alerts you get in Settings, Notifications.'],
        href: '/inbox',
        open: 'Open alerts',
      },
    ],
  },
  {
    id: 'accounts',
    title: 'Accounts and cards',
    topics: [
      {
        id: 'banks',
        title: 'Banks and accounts',
        icon: 'bank',
        tone: 'teal',
        about: 'Every bank account, card and wallet, grouped by currency.',
        steps: ['Open Settings, Banks & accounts.', 'Tap + to add a bank, card or wallet.', PLAY_BUILD ? 'Add the SMS sender name to help identify pasted alerts.' : 'Add the SMS sender name so Tijori reads its messages.', 'Tap an account for its balance, latest entries and details.'],
        href: '/banks',
        open: 'Open accounts',
      },
      {
        id: 'balance',
        title: 'Fix a wrong balance',
        icon: 'refresh',
        tone: 'orange',
        about: 'When the app and the bank disagree, set the real number.',
        steps: [
          'Open the account from Banks & accounts and edit it.',
          'Type the balance your bank shows. For a card, tap Update amount owed on Credit cards.',
          'Tijori saves one balancing entry. Delete it from Activity if you made a mistake.',
          'Or import the bank statement. The balance then matches the bank.',
        ],
        href: '/banks',
        open: 'Open accounts',
      },
      {
        id: 'cash',
        title: 'Cash wallet',
        icon: 'cash',
        tone: 'green',
        about: 'ATM withdrawals move money into cash. Cash spends take it out.',
        steps: [PLAY_BUILD ? 'Record an ATM withdrawal manually.' : 'An ATM SMS adds to the wallet on its own.', 'Log cash spends with + on Home.', 'Open the wallet to see what is left.'],
        href: '/cash',
        open: 'Open cash',
      },
      {
        id: 'transfers',
        title: 'Transfers between your accounts',
        icon: 'transfer',
        tone: 'blue',
        about: 'Money moved between your own accounts is never counted as spending.',
        steps: [PLAY_BUILD ? 'Record own-account transfers with the Transfer form.' : 'Tijori pairs the debit SMS and the credit SMS into one transfer.', 'Open Settings, Own account transfers, to fix any it counted twice.'],
        href: '/transfers',
        open: 'Open transfers',
      },
      {
        id: 'cards',
        title: 'Credit cards',
        icon: 'card',
        tone: 'purple',
        about: 'What you owe, the limit left, spend in this cycle and the due date.',
        steps: ['Open Credit cards.', 'Add a card with its limit, statement day and due day.', 'Tap See entries to check or delete what was logged on it.'],
        href: '/cards',
        open: 'Open cards',
      },
      {
        id: 'cardbill',
        title: 'Pay a card bill',
        icon: 'check',
        tone: 'green',
        about: 'A bill payment is a transfer from the bank to the card. It is not a spend.',
        steps: ['Pay from your bank app as usual.', PLAY_BUILD ? 'Use Pay bill to record the payment.' : 'The SMS lowers the bank balance and the card dues together.', 'No SMS? Open Credit cards and tap Pay bill.'],
        href: '/cards',
        open: 'Open cards',
      },
      {
        id: 'carddesign',
        title: 'Design each card',
        icon: 'sun',
        tone: 'pink',
        about: 'Pick a colour and a pattern so you know each card at a glance.',
        steps: ['Open Credit cards and tap a card.', 'Scroll to Card design.', 'Pick one of 12 colours and one of 6 patterns.'],
        href: '/cards',
        open: 'Open cards',
      },
      {
        id: 'cardloans',
        title: 'Card loans and EMIs',
        icon: 'bills',
        tone: 'red',
        about: 'A loan taken on a card: monthly cost, instalments left, total still to pay.',
        steps: ['Open Card loans.', 'Enter the amount, months and charges.', 'Tijori works out the EMI and counts down each month.'],
        href: '/loans',
        open: 'Open card loans',
      },
      {
        id: 'statements',
        title: 'Check a month against the bank',
        icon: 'log',
        tone: 'blue',
        about: 'Match your bank statement with what Tijori saved.',
        steps: ['Open Settings, Statements & audit.', 'Paste the statement rows or import the file.', 'Tijori shows what is missing and what is extra.'],
        href: '/statements',
        open: 'Open statements',
      },
      {
        id: 'upi',
        title: 'UPI apps',
        icon: 'phone',
        tone: 'purple',
        about: 'Google Pay, PhonePe, Paytm and BHIM payments, read from their notifications.',
        steps: ['Open Settings, UPI apps.', 'Turn on notification access.', 'Pick the account these apps pay from.'],
        href: '/upi',
        open: 'Open UPI apps',
      },
    ],
  },
  {
    id: 'plan',
    title: 'Plan ahead',
    topics: [
      {
        id: 'budgets',
        title: 'Budgets',
        icon: 'budget',
        tone: 'orange',
        about: 'A monthly limit for one category. It never moves money. It only warns you.',
        steps: ['Open Budgets and tap +.', 'Pick a category and a monthly amount.', 'The bar fills as you spend. An alert comes when you get close.'],
        href: '/budgets',
        open: 'Open Budgets',
      },
      {
        id: 'categories',
        title: 'Categories and auto-assign words',
        icon: 'tag',
        tone: 'orange',
        about: 'Rename categories, add your own, and teach words that pick a category.',
        steps: ['Open Settings, Categories.', 'Tap a category to rename it or set its budget.', 'Add words such as CARREFOUR. Any SMS with that word gets this category.'],
        href: '/categories',
        open: 'Open categories',
      },
      {
        id: 'bills',
        title: 'Bills',
        icon: 'bills',
        tone: 'blue',
        about: 'Rent, phone, school fees. Each with an amount and a due date.',
        steps: ['Open Bills and tap +.', 'Set the amount, due date and how often it repeats.', 'Tap a due date to mark it paid, and log the expense if you want.'],
        href: '/bills',
        open: 'Open Bills',
      },
      {
        id: 'subs',
        title: 'Subscriptions',
        icon: 'subs',
        tone: 'pink',
        about: 'Charges that come back every month or year, found from your entries.',
        steps: ['Open Subscriptions.', 'See the cost of each, the next date, and which ones got dearer.'],
        href: '/subscriptions',
        open: 'Open Subscriptions',
      },
      {
        id: 'upcoming',
        title: 'Upcoming',
        icon: 'calendar',
        tone: 'red',
        about: 'The next 30 days: bills, card dues, SIPs, deposits maturing and premiums.',
        steps: ['Open Invest and tap Upcoming.', 'Tap an item to open it.'],
        href: '/upcoming',
        open: 'Open Upcoming',
      },
      {
        id: 'goals',
        title: 'Savings goals',
        icon: 'target',
        tone: 'green',
        about: 'A target amount and a date. Tijori tells you how much to save each month.',
        steps: ['Open Savings goals and tap +.', 'Set the target and the date.', 'Log money moved in or out. The goal shows if you are on track.'],
        href: '/goals',
        open: 'Open goals',
      },
      {
        id: 'flow',
        title: 'Cash flow',
        icon: 'transfer',
        tone: 'teal',
        about: 'Income and spending by category, for a month, a year or all time.',
        steps: ['Open Cash flow.', 'Switch the period at the top.', 'Tap a category to see its entries.'],
        href: '/flow',
        open: 'Open Cash flow',
      },
    ],
  },
  {
    id: 'wealth',
    title: 'Investments and net worth',
    topics: [
      {
        id: 'invest',
        title: 'All investments',
        icon: 'income',
        tone: 'green',
        about: 'Every investment in one place: what it is worth, what went in, what is next.',
        steps: ['Open Invest.', 'Tap a kind such as Shares or Deposits to see its list.', 'Choose what counts in the total in Settings, Investments total.'],
        href: '/invest',
        open: 'Open Invest',
      },
      {
        id: 'stocks',
        title: 'Shares',
        icon: 'insights',
        tone: 'blue',
        about: 'Holdings per market with live prices, gain and a chart.',
        steps: ['Open Shares and tap +.', 'Type the symbol, the quantity and what you paid.', 'Tap a holding for its price chart and today’s move.'],
        href: '/stocks',
        open: 'Open Shares',
      },
      {
        id: 'sips',
        title: 'Mutual funds and SIPs',
        icon: 'piggy',
        tone: 'purple',
        about: 'Value, gain, monthly amount and the next instalment date.',
        steps: ['Open Mutual funds and tap +.', 'Enter the fund, the monthly amount and the date.', 'Use the calculator to see what a SIP grows to.'],
        href: '/sips',
        open: 'Open funds',
      },
      {
        id: 'connect',
        title: 'Link Zerodha, Groww or a CAS file',
        icon: 'link',
        tone: 'green',
        about: 'Pull your holdings in so you do not type them. Keys stay on this phone.',
        steps: [
          'Open Settings, Investments.',
          'Groww: paste the TOTP token and secret once. It then syncs by itself each day.',
          'Zerodha: tap Log in and sync once a day. Zerodha does not allow an automatic login.',
          'CAMS and KFintech: in Import CAS, tap Ask CAMS for your CAS. Open the PDF from your email and choose Tijori.',
          'Fund prices update on their own every day.',
        ],
        href: '/connect',
        open: 'Open Connect',
      },
      {
        id: 'deposits',
        title: 'Fixed and recurring deposits',
        icon: 'bank',
        tone: 'teal',
        about: 'Principal, rate, maturity date and maturity value, with TDS.',
        steps: ['Open Fixed deposits and tap +.', 'Enter the amount, rate and dates.', 'An alert comes before a deposit matures.'],
        href: '/deposits',
        open: 'Open deposits',
      },
      {
        id: 'assets',
        title: 'Gold, silver, PF and more',
        icon: 'metal',
        tone: 'orange',
        about: 'Anything else of value. Gold and silver follow the live rate.',
        steps: ['Open Assets and tap +.', 'For gold, enter the grams and the purity.', 'The value updates with the market.'],
        href: '/assets',
        open: 'Open assets',
      },
      {
        id: 'property',
        title: 'Property',
        icon: 'home2',
        tone: 'blue',
        about: 'Value, purchase price, loan, photos and papers for each property.',
        steps: ['Open Property and tap +.', 'Add the value, the loan and photos.', 'Attach the sale deed and receipts.'],
        href: '/properties',
        open: 'Open Property',
      },
      {
        id: 'insurance',
        title: 'Insurance',
        icon: 'shield',
        tone: 'red',
        about: 'Cover, yearly premium and the next premium date for each policy.',
        steps: ['Open Insurance and tap +.', 'Scan the policy paper to fill most of the form.', 'A reminder comes before each premium.'],
        href: '/insurance',
        open: 'Open Insurance',
      },
      {
        id: 'networth',
        title: 'Net worth',
        icon: 'wealth',
        tone: 'teal',
        about: 'Everything you own minus everything you owe, with a trend line.',
        steps: ['Open Net worth.', 'Each currency has its own total.', 'Set conversion rates in Settings to see one combined number.'],
        href: '/wealth',
        open: 'Open Net worth',
      },
      {
        id: 'fx',
        title: 'Conversion rates',
        icon: 'transfer',
        tone: 'blue',
        about: 'How Tijori adds AED, INR and USD into one net worth.',
        steps: ['Open Settings, Conversion rates.', 'Leave a box empty to use the live rate.', 'Type a rate to fix it yourself.'],
        href: '/fx',
        open: 'Open rates',
      },
    ],
  },
  {
    id: 'people',
    title: 'People',
    topics: [
      {
        id: 'givetake',
        title: 'Give & Take',
        icon: 'givetake',
        tone: 'orange',
        about: 'Money you lent to someone, or owe to someone, with no interest.',
        steps: ['Open Give & Take and add a person.', 'Record each payment as it comes.', 'Split a bill from any entry: open the entry and tap Split this bill.'],
        href: '/give-take',
        open: 'Open Give & Take',
      },
      {
        id: 'byaaz',
        title: 'Byaaz: lending at interest',
        icon: 'givetake',
        tone: 'purple',
        about: 'What is out, the interest waiting, and each loan.',
        steps: ['Open Byaaz and tap +.', 'Enter the person, the amount, the rate and the start date.', 'Record interest or principal as it is paid back.'],
        href: '/byaaz',
        open: 'Open Byaaz',
      },
    ],
  },
  {
    id: 'reports',
    title: 'Insights and reports',
    topics: [
      {
        id: 'insights',
        title: 'Insights',
        icon: 'insights',
        tone: 'blue',
        about: 'Spend by category, one card per currency. Currencies never mix.',
        steps: ['Open Insights.', 'Tap a slice to see its entries.'],
        href: '/insights',
        open: 'Open Insights',
      },
      {
        id: 'wrap',
        title: 'Month wrap and year review',
        icon: 'gift',
        tone: 'pink',
        about: 'Your month or year as a story, one fact on each card.',
        steps: ['Open Month wrap from Insights.', 'Swipe through the cards.', 'Share any card as a picture.'],
        href: '/wrap',
        open: 'Open Month wrap',
      },
      {
        id: 'report',
        title: 'Reports',
        icon: 'doc',
        tone: 'teal',
        about: 'A report of everything, with filters and sorting, ready to send.',
        steps: ['Open Report.', 'Pick the dates, accounts and kinds.', 'Preview it, then share.'],
        href: '/report',
        open: 'Open Report',
      },
      {
        id: 'tax',
        title: 'Tax',
        icon: 'tax',
        tone: 'red',
        about: 'An estimate for India, resident or NRI, under the new regime.',
        steps: ['Open Settings, Tax.', 'Check the income Tijori found.', 'See the slab you fall in and the tax due.'],
        href: '/tax',
        open: 'Open Tax',
      },
    ],
  },
  {
    id: 'markets',
    title: 'Markets and widgets',
    topics: [
      {
        id: 'drawer',
        title: 'Markets drawer',
        icon: 'metal',
        tone: 'orange',
        about: 'Live AED to rupee, gold and silver per 10 grams, and shares you follow.',
        steps: ['On Home, swipe right. Or tap the Tijori logo.', 'On the last page, swipe left to open it from the other side.', 'Type an amount in the converter.', 'Pick India, UAE or US, type a symbol, and tap Follow.'],
        markets: true,
        open: 'Open Markets',
      },
      {
        id: 'widgets',
        title: 'Home screen widgets',
        icon: 'phone',
        tone: 'blue',
        about: 'Spent today, Cards and Rates, on your phone’s home screen.',
        steps: ['Long press an empty spot on the home screen.', 'Tap Widgets and find Tijori.', 'Drag a widget out.', 'Open Tijori once so the numbers reach the widget.', 'Hide amounts also masks the widgets.'],
      },
    ],
  },
  {
    id: 'docs',
    title: 'Documents',
    topics: [
      {
        id: 'docs',
        title: 'Papers and IDs',
        icon: 'doc',
        tone: 'teal',
        about: 'Passport, visa, licence and contracts as PDFs or photos, kept on this phone.',
        steps: ['Open Docs and tap +.', 'Add pages with the camera or pick a file.', 'Set an expiry date to get a reminder before it runs out.'],
        href: '/docs',
        open: 'Open Docs',
      },
    ],
  },
  {
    id: 'privacy',
    title: 'Privacy and safety',
    topics: [
      {
        id: 'lock',
        title: 'App lock',
        icon: 'fingerprint',
        tone: 'green',
        about: 'The safe door opens with your fingerprint or the phone PIN.',
        steps: ['Open Settings.', 'Turn on App lock.', 'Lock again after sets how long Tijori stays open when you step out.', 'Block screenshots keeps the app out of screenshots and recent apps.', 'Turn Unlock sound on or off.'],
        href: '/settings',
        open: 'Open Settings',
      },
      {
        id: 'hide',
        title: 'Hide amounts',
        icon: 'eyeOff',
        tone: 'gray',
        about: 'Shows dots in place of numbers, in the app and in the widgets.',
        steps: ['Tap the eye on Home.', 'Tap it again to show the numbers.'],
        href: '/',
        open: 'Go to Home',
      },
      {
        id: 'ask',
        title: 'Ask Tijori a question',
        icon: 'search',
        tone: 'blue',
        about: 'Type a question in Search, in plain words. The answer is worked out on your phone.',
        steps: ['Open Activity and tap the search icon.', 'Type: how much on fuel last month.', 'Or: biggest spend this week. How many times at Starbucks. Average per day this month.', 'The entries behind the answer show below it.'],
        href: '/search',
        open: 'Open Search',
      },
      {
        id: 'afford',
        title: 'Can I afford it?',
        icon: 'tag',
        tone: 'pink',
        about: 'Check a price before you buy. See it as hours of your work.',
        steps: ['On Home, tap Can I afford it?', 'Type the price.', 'Read the verdict, the hours of work it costs, and what is left of your budget.', 'Bought it? Tap I bought it. Log it.'],
        href: '/afford',
        open: 'Open the check',
      },
      {
        id: 'twins',
        title: 'Charged twice?',
        icon: 'refund',
        tone: 'red',
        about: 'Tijori spots the same shop taking the same amount twice within 15 minutes.',
        steps: ['A red card shows on Home when it finds one.', 'Tap Check it to see both payments.', 'Paid once? Ask your bank to reverse one.', 'Both right? Tap Both are right and the card goes.'],
      },
      {
        id: 'iphone-sms',
        title: 'Bank messages on iPhone',
        icon: 'phone',
        tone: 'blue',
        about: 'iPhone lets no app read SMS. A Shortcuts automation hands each bank message to Tijori instead.',
        steps: [
          'Open Shortcuts, Automation, New Automation, Message.',
          'Sender: your bank, like HDFCBK. Message contains: Rs. Run Immediately.',
          'Add the action URL Encode with the Message as input.',
          'Add Open URLs: tijori://sms-in?from=HDFCBK&text= followed by the URL Encoded Text.',
          'One automation per bank. The payment lands in Review, like on Android.',
        ],
      },
      {
        id: 'cloud',
        title: 'Same Tijori on every family phone',
        icon: 'cloud',
        tone: 'blue',
        about: 'Sign in with Google on each phone. Data is locked on the phone with your family passphrase before it leaves.',
        steps: [
          'Open Settings, Family sync, Set up new. Paste your Supabase project URL and key once.',
          'Tap Continue with Google, then Start a family Tijori. Pick a passphrase and write it down.',
          'Tap Make an invite code. Can edit or Can view. Send the code, and tell the passphrase in person.',
          'On the other phone: Family sync, I have a code, sign in with Google, type the passphrase.',
          'Syncs on its own. Lock, look, alerts and broker keys stay per phone.',
        ],
        href: '/cloud',
        open: 'Open Family sync',
      },
      {
        id: 'backup',
        title: 'Backup, export and restore',
        icon: 'backup',
        tone: 'blue',
        about: 'One file holds everything. Keep a copy before you change phones.',
        steps: ['Open Settings, Backup & export.', 'Save a JSON backup, or a CSV for a spreadsheet.', 'On a new phone, tap Restore and pick the file.', 'The backup file has no password. Keep it somewhere private.'],
        href: '/backup',
        open: 'Open Backup',
      },
      {
        id: 'tracking',
        title: 'Pause tracking',
        icon: 'pause',
        tone: 'orange',
        about: 'Stop reading SMS for a while. Your bank apps keep working.',
        steps: ['Open Settings and turn off Track bank messages.', 'Turn it on again later.', 'Tap Catch up to review what came in between.'],
        href: '/settings',
        open: 'Open Settings',
      },
      {
        id: 'teach',
        title: 'Teach a message Tijori missed',
        icon: 'message',
        tone: 'orange',
        about: 'When a bank SMS is not picked up, show Tijori what it means.',
        steps: ['Open Settings, Bank messages, and pick the bank.', 'Paste the real message.', 'Pick what it is. Tijori shows what it found before it saves the pattern.', 'Activity log shows every message and why it was skipped.'],
        href: '/bank-messages',
        open: 'Open Bank messages',
      },
      {
        id: 'notifications',
        title: 'Notifications, sounds and quiet hours',
        icon: 'bell',
        tone: 'red',
        about: 'Pick which alerts you get, their sounds, and hours with no alerts.',
        steps: ['Open Settings, Notifications.', 'Money coming in and money going out each have a sound.', 'Set quiet hours. Urgent alerts still get through.'],
        href: '/notifications',
        open: 'Open Notifications',
      },
    ],
  },
  {
    id: 'look',
    title: 'Make it yours',
    topics: [
      {
        id: 'themes',
        title: 'Themes',
        icon: 'sun',
        tone: 'orange',
        about: 'Everyday themes and festival themes such as Diwali, Eid and Christmas.',
        steps: ['Open Settings and scroll to Theme.', 'Tap a theme to try it.', 'Pick Light, Dark or Auto.', 'The lock screen follows the theme.'],
        href: '/settings',
        open: 'Open Settings',
      },
      {
        id: 'dock',
        title: 'Dock and More',
        icon: 'more',
        tone: 'blue',
        about: 'The dock holds Home, three pages and More.',
        steps: ['Tap More to see every page.', 'Tap the pin beside a page to keep it in the dock.', 'With no pins, the dock shows the pages you open most.'],
      },
      {
        id: 'simple',
        title: 'Simple mode',
        icon: 'family',
        tone: 'green',
        about: 'A big, plain home with only the basics. Good for parents.',
        steps: ['Open Settings.', 'Turn on Simple mode.'],
        href: '/settings',
        open: 'Open Settings',
      },
      {
        id: 'confetti',
        title: 'Confetti and sounds',
        icon: 'gift',
        tone: 'pink',
        about: 'A small party when salary or any income lands.',
        steps: ['Open Settings.', 'Turn Confetti when money comes in on or off.'],
        href: '/settings',
        open: 'Open Settings',
      },
    ],
  },
];

/** Topics that match what was typed, keeping their sections. Every word must appear somewhere in the topic. */
export const GUIDE: GuideSection[] = PLAY_BUILD ? ALL_GUIDE.map(section => ({
  ...section,
  topics: section.topics.filter(topic => !['upi', 'iphone-sms', 'tracking'].includes(topic.id)),
})) : ALL_GUIDE;

export function searchGuide(query: string, guide: GuideSection[] = GUIDE): GuideSection[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return guide;
  return guide
    .map((s) => ({
      ...s,
      topics: s.topics.filter((t) => {
        const hay = `${s.title} ${t.title} ${t.about} ${t.steps.join(' ')}`.toLowerCase();
        return words.every((w) => hay.includes(w));
      }),
    }))
    .filter((s) => s.topics.length > 0);
}

export interface Tip {
  id: string;
  icon: IconName;
  tone: Tone;
  title: string;
  body: string;
  action?: { label: string; href?: string; markets?: boolean };
}

export const TIPS: Tip[] = [
  { id: 'tour', icon: 'book', tone: 'blue', title: 'New here? Take the tour', body: 'One minute. Ten cards. Everything Tijori does.', action: { label: 'Start tour', href: '/tour' } },
  { id: 'markets', icon: 'metal', tone: 'orange', title: 'Swipe right for live rates', body: 'Gold, silver, AED to rupee and your shares sit behind this page. Tapping the logo opens it too.', action: { label: 'Show me', markets: true } },
  { id: 'safe', icon: 'calendar', tone: 'purple', title: 'Tap Safe to spend', body: 'It opens every spend of today.' },
  { id: 'dock', icon: 'pin', tone: 'green', title: 'Pin your pages', body: 'Open More in the dock and tap a pin. The page stays in the dock.' },
  { id: 'widgets', icon: 'phone', tone: 'blue', title: 'Put Tijori on your home screen', body: 'Long press the home screen, tap Widgets, then Tijori. Three widgets wait there.' },
  { id: 'cards', icon: 'card', tone: 'pink', title: 'Colour your cards', body: 'Each credit card takes its own colour and pattern.', action: { label: 'Open cards', href: '/cards' } },
  { id: 'guide', icon: 'search', tone: 'teal', title: 'Stuck? Open the guide', body: 'Every feature has short steps. It also sits at the top of Settings.', action: { label: 'Open guide', href: '/guide' } },
];

/** The next tip to show on Home, or null when all were seen or tips are off. The tour tip goes away once the tour was seen. */
export function nextTip(seen: string[], tourSeen: boolean, off: boolean, tips: Tip[] = TIPS): Tip | null {
  if (off) return null;
  return tips.find((t) => !seen.includes(t.id) && !(t.id === 'tour' && tourSeen)) ?? null;
}

/** How many tips are still unseen, counting the one on screen. */
export function tipsLeft(seen: string[], tourSeen: boolean, tips: Tip[] = TIPS): number {
  return tips.filter((t) => !seen.includes(t.id) && !(t.id === 'tour' && tourSeen)).length;
}
