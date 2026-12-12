/** Where to ask for a CAS. Both send one PDF with every fund from CAMS and KFintech, by email, usually within the hour. */
export const CAS_SOURCES = [
  { id: 'cams', label: 'Ask CAMS for your CAS', hint: 'camsonline.com · funds from CAMS and KFintech', url: 'https://www.camsonline.com/Investors/Statements/Consolidated-Account-Statement' },
  { id: 'kfin', label: 'Or ask KFintech', hint: 'mfs.kfintech.com · same statement', url: 'https://mfs.kfintech.com/investor/General/ConsolidatedAccountStatement' },
] as const;
