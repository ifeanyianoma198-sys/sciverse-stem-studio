// Shared intent detection, timezone conversion, and adaptive prompt builder
// Used across server.ts, api/chat.ts, and AiChatAssistantView.tsx

export interface CountryInfo {
  canonicalName: string;
  flagEmoji: string;
}

const RAW_COUNTRIES: Array<[string[], string, string]> = [
  [['afghanistan'], 'Afghanistan', '🇦🇫'],
  [['albania'], 'Albania', '🇦🇱'],
  [['algeria'], 'Algeria', '🇩🇿'],
  [['andorra'], 'Andorra', '🇦🇩'],
  [['angola'], 'Angola', '🇦🇴'],
  [['antigua and barbuda'], 'Antigua and Barbuda', '🇦🇬'],
  [['argentina'], 'Argentina', '🇦🇷'],
  [['armenia'], 'Armenia', '🇦🇲'],
  [['australia', 'aussie'], 'Australia', '🇦🇺'],
  [['austria'], 'Austria', '🇦🇹'],
  [['azerbaijan'], 'Azerbaijan', '🇦🇿'],
  [['bahamas', 'the bahamas'], 'Bahamas', '🇧🇸'],
  [['bahrain'], 'Bahrain', '🇧🇭'],
  [['bangladesh'], 'Bangladesh', '🇧🇩'],
  [['barbados'], 'Barbados', '🇧🇧'],
  [['belarus'], 'Belarus', '🇧🇾'],
  [['belgium'], 'Belgium', '🇧🇪'],
  [['belize'], 'Belize', '🇧🇿'],
  [['benin', 'benin republic'], 'Benin', '🇧🇯'],
  [['bhutan'], 'Bhutan', '🇧🇹'],
  [['bolivia'], 'Bolivia', '🇧🇴'],
  [['bosnia', 'bosnia and herzegovina'], 'Bosnia and Herzegovina', '🇧🇦'],
  [['botswana'], 'Botswana', '🇧🇼'],
  [['brazil', 'brasil'], 'Brazil', '🇧🇷'],
  [['brunei'], 'Brunei', '🇧🇳'],
  [['bulgaria'], 'Bulgaria', '🇧🇬'],
  [['burkina faso'], 'Burkina Faso', '🇧🇫'],
  [['burundi'], 'Burundi', '🇧🇮'],
  [['cabo verde', 'cape verde'], 'Cabo Verde', '🇨🇻'],
  [['cambodia'], 'Cambodia', '🇰🇭'],
  [['cameroon'], 'Cameroon', '🇨🇲'],
  [['canada'], 'Canada', '🇨🇦'],
  [['central african republic', 'car'], 'Central African Republic', '🇨🇫'],
  [['chad'], 'Chad', '🇹🇩'],
  [['chile'], 'Chile', '🇨🇱'],
  [['china', 'prc', "people's republic of china"], 'China', '🇨🇳'],
  [['colombia'], 'Colombia', '🇨🇴'],
  [['comoros'], 'Comoros', '🇰🇲'],
  [['congo', 'republic of the congo'], 'Republic of the Congo', '🇨🇬'],
  [['dr congo', 'drc', 'democratic republic of the congo', 'congo-kinshasa'], 'Democratic Republic of the Congo', '🇨🇩'],
  [['costa rica'], 'Costa Rica', '🇨🇷'],
  [["cote d'ivoire", 'cote divoire', 'ivory coast'], "Côte d'Ivoire", '🇨🇮'],
  [['croatia'], 'Croatia', '🇭🇷'],
  [['cuba'], 'Cuba', '🇨🇺'],
  [['cyprus'], 'Cyprus', '🇨🇾'],
  [['czechia', 'czech republic'], 'Czech Republic', '🇨🇿'],
  [['denmark'], 'Denmark', '🇩🇰'],
  [['djibouti'], 'Djibouti', '🇩🇯'],
  [['dominica'], 'Dominica', '🇩🇲'],
  [['dominican republic'], 'Dominican Republic', '🇩🇴'],
  [['ecuador'], 'Ecuador', '🇪🇨'],
  [['egypt'], 'Egypt', '🇪🇬'],
  [['el salvador'], 'El Salvador', '🇸🇻'],
  [['equatorial guinea'], 'Equatorial Guinea', '🇬🇶'],
  [['eritrea'], 'Eritrea', '🇪🇷'],
  [['estonia'], 'Estonia', '🇪🇪'],
  [['eswatini', 'swaziland'], 'Eswatini', '🇸🇿'],
  [['ethiopia'], 'Ethiopia', '🇪🇹'],
  [['fiji'], 'Fiji', '🇫🇯'],
  [['finland'], 'Finland', '🇫🇮'],
  [['france'], 'France', '🇫🇷'],
  [['gabon'], 'Gabon', '🇬🇦'],
  [['gambia', 'the gambia'], 'The Gambia', '🇬🇲'],
  [['georgia'], 'Georgia', '🇬🇪'],
  [['germany'], 'Germany', '🇩🇪'],
  [['ghana'], 'Ghana', '🇬🇭'],
  [['greece'], 'Greece', '🇬🇷'],
  [['grenada'], 'Grenada', '🇬🇩'],
  [['guatemala'], 'Guatemala', '🇬🇹'],
  [['guinea'], 'Guinea', '🇬🇳'],
  [['guinea-bissau', 'guinea bissau'], 'Guinea-Bissau', '🇬🇼'],
  [['guyana'], 'Guyana', '🇬🇾'],
  [['haiti'], 'Haiti', '🇭🇹'],
  [['honduras'], 'Honduras', '🇭🇳'],
  [['hungary'], 'Hungary', '🇭🇺'],
  [['iceland'], 'Iceland', '🇮🇸'],
  [['india'], 'India', '🇮🇳'],
  [['indonesia'], 'Indonesia', '🇮🇩'],
  [['iran'], 'Iran', '🇮🇷'],
  [['iraq'], 'Iraq', '🇮🇶'],
  [['ireland', 'republic of ireland'], 'Ireland', '🇮🇪'],
  [['israel'], 'Israel', '🇮🇱'],
  [['italy'], 'Italy', '🇮🇹'],
  [['jamaica'], 'Jamaica', '🇯🇲'],
  [['japan'], 'Japan', '🇯🇵'],
  [['jordan'], 'Jordan', '🇯🇴'],
  [['kazakhstan'], 'Kazakhstan', '🇰🇿'],
  [['kenya'], 'Kenya', '🇰🇪'],
  [['kiribati'], 'Kiribati', '🇰🇮'],
  [['kosovo'], 'Kosovo', '🇽🇰'],
  [['kuwait'], 'Kuwait', '🇰🇼'],
  [['kyrgyzstan'], 'Kyrgyzstan', '🇰🇬'],
  [['laos'], 'Laos', '🇱🇦'],
  [['latvia'], 'Latvia', '🇱🇻'],
  [['lebanon'], 'Lebanon', '🇱🇧'],
  [['lesotho'], 'Lesotho', '🇱🇸'],
  [['liberia'], 'Liberia', '🇱🇷'],
  [['libya'], 'Libya', '🇱🇾'],
  [['liechtenstein'], 'Liechtenstein', '🇱🇮'],
  [['lithuania'], 'Lithuania', '🇱🇹'],
  [['luxembourg'], 'Luxembourg', '🇱🇺'],
  [['madagascar'], 'Madagascar', '🇲🇬'],
  [['malawi'], 'Malawi', '🇲🇼'],
  [['malaysia'], 'Malaysia', '🇲🇾'],
  [['maldives'], 'Maldives', '🇲🇻'],
  [['mali'], 'Mali', '🇲🇱'],
  [['malta'], 'Malta', '🇲🇹'],
  [['marshall islands'], 'Marshall Islands', '🇲🇭'],
  [['mauritania'], 'Mauritania', '🇲🇷'],
  [['mauritius'], 'Mauritius', '🇲🇺'],
  [['mexico'], 'Mexico', '🇲🇽'],
  [['micronesia'], 'Micronesia', '🇫🇲'],
  [['moldova'], 'Moldova', '🇲🇩'],
  [['monaco'], 'Monaco', '🇲🇨'],
  [['mongolia'], 'Mongolia', '🇲🇳'],
  [['montenegro'], 'Montenegro', '🇲🇪'],
  [['morocco'], 'Morocco', '🇲🇦'],
  [['mozambique'], 'Mozambique', '🇲🇿'],
  [['myanmar', 'burma'], 'Myanmar', '🇲🇲'],
  [['namibia'], 'Namibia', '🇳🇦'],
  [['nauru'], 'Nauru', '🇳🇷'],
  [['nepal'], 'Nepal', '🇳🇵'],
  [['netherlands', 'holland', 'the netherlands'], 'Netherlands', '🇳🇱'],
  [['new zealand'], 'New Zealand', '🇳🇿'],
  [['nicaragua'], 'Nicaragua', '🇳🇮'],
  [['niger'], 'Niger', '🇳🇪'],
  [['nigeria'], 'Nigeria', '🇳🇬'],
  [['north korea'], 'North Korea', '🇰🇵'],
  [['north macedonia', 'macedonia'], 'North Macedonia', '🇲🇰'],
  [['norway'], 'Norway', '🇳🇴'],
  [['oman'], 'Oman', '🇴🇲'],
  [['pakistan'], 'Pakistan', '🇵🇰'],
  [['palau'], 'Palau', '🇵🇼'],
  [['palestine'], 'Palestine', '🇵🇸'],
  [['panama'], 'Panama', '🇵🇦'],
  [['papua new guinea'], 'Papua New Guinea', '🇵🇬'],
  [['paraguay'], 'Paraguay', '🇵🇾'],
  [['peru'], 'Peru', '🇵🇪'],
  [['philippines', 'the philippines'], 'Philippines', '🇵🇭'],
  [['poland'], 'Poland', '🇵🇱'],
  [['portugal'], 'Portugal', '🇵🇹'],
  [['qatar'], 'Qatar', '🇶🇦'],
  [['romania'], 'Romania', '🇷🇴'],
  [['russia', 'russian federation'], 'Russia', '🇷🇺'],
  [['rwanda'], 'Rwanda', '🇷🇼'],
  [['saint kitts and nevis'], 'Saint Kitts and Nevis', '🇰🇳'],
  [['saint lucia'], 'Saint Lucia', '🇱🇨'],
  [['saint vincent and the grenadines'], 'Saint Vincent and the Grenadines', '🇻🇨'],
  [['samoa'], 'Samoa', '🇼🇸'],
  [['san marino'], 'San Marino', '🇸🇲'],
  [['sao tome and principe'], 'São Tomé and Príncipe', '🇸🇹'],
  [['saudi arabia', 'ksa'], 'Saudi Arabia', '🇸🇦'],
  [['senegal'], 'Senegal', '🇸🇳'],
  [['serbia'], 'Serbia', '🇷🇸'],
  [['seychelles'], 'Seychelles', '🇸🇨'],
  [['sierra leone'], 'Sierra Leone', '🇸🇱'],
  [['singapore'], 'Singapore', '🇸🇬'],
  [['slovakia'], 'Slovakia', '🇸🇰'],
  [['slovenia'], 'Slovenia', '🇸🇮'],
  [['solomon islands'], 'Solomon Islands', '🇸🇧'],
  [['somalia'], 'Somalia', '🇸🇴'],
  [['south africa'], 'South Africa', '🇿🇦'],
  [['south korea', 'korea'], 'South Korea', '🇰🇷'],
  [['south sudan'], 'South Sudan', '🇸🇸'],
  [['spain'], 'Spain', '🇪🇸'],
  [['sri lanka'], 'Sri Lanka', '🇱🇰'],
  [['sudan'], 'Sudan', '🇸🇩'],
  [['suriname'], 'Suriname', '🇸🇷'],
  [['sweden'], 'Sweden', '🇸🇪'],
  [['switzerland'], 'Switzerland', '🇨🇭'],
  [['syria'], 'Syria', '🇸🇾'],
  [['taiwan'], 'Taiwan', '🇹🇼'],
  [['tajikistan'], 'Tajikistan', '🇹🇯'],
  [['tanzania'], 'Tanzania', '🇹🇿'],
  [['thailand'], 'Thailand', '🇹🇭'],
  [['timor-leste', 'east timor'], 'Timor-Leste', '🇹🇱'],
  [['togo'], 'Togo', '🇹🇬'],
  [['tonga'], 'Tonga', '🇹🇴'],
  [['trinidad and tobago'], 'Trinidad and Tobago', '🇹🇹'],
  [['tunisia'], 'Tunisia', '🇹🇳'],
  [['turkey', 'turkiye'], 'Turkey', '🇹🇷'],
  [['turkmenistan'], 'Turkmenistan', '🇹🇲'],
  [['tuvalu'], 'Tuvalu', '🇹🇻'],
  [['uganda'], 'Uganda', '🇺🇬'],
  [['ukraine'], 'Ukraine', '🇺🇦'],
  [['united arab emirates', 'uae'], 'United Arab Emirates', '🇦🇪'],
  [['united kingdom', 'uk', 'u.k.', 'britain', 'great britain', 'england', 'scotland', 'wales'], 'United Kingdom', '🇬🇧'],
  [['united states', 'usa', 'u.s.a.', 'u.s.', 'us', 'united states of america', 'america'], 'United States', '🇺🇸'],
  [['uruguay'], 'Uruguay', '🇺🇾'],
  [['uzbekistan'], 'Uzbekistan', '🇺🇿'],
  [['vanuatu'], 'Vanuatu', '🇻🇺'],
  [['vatican city', 'vatican'], 'Vatican City', '🇻🇦'],
  [['venezuela'], 'Venezuela', '🇻🇪'],
  [['vietnam', 'viet nam'], 'Vietnam', '🇻🇳'],
  [['yemen'], 'Yemen', '🇾🇪'],
  [['zambia'], 'Zambia', '🇿🇲'],
  [['zimbabwe'], 'Zimbabwe', '🇿🇼'],
];

const COUNTRY_LOOKUP = new Map<string, CountryInfo>();
for (const [aliases, canonicalName, flagEmoji] of RAW_COUNTRIES) {
  for (const alias of aliases) {
    COUNTRY_LOOKUP.set(alias.toLowerCase(), { canonicalName, flagEmoji });
  }
}

export function lookupCountry(raw: string): CountryInfo | null {
  const norm = raw
    .toLowerCase()
    .replace(/['’`]/g, "'")
    .replace(/[?!.,:;]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!norm) return null;
  return COUNTRY_LOOKUP.get(norm) || null;
}

const TIMEZONE_LOCATIONS: Record<string, { label: string; timeZone: string }> = {
  // Africa
  nigeria: { label: 'Nigeria', timeZone: 'Africa/Lagos' },
  lagos: { label: 'Lagos, Nigeria', timeZone: 'Africa/Lagos' },
  abuja: { label: 'Abuja, Nigeria', timeZone: 'Africa/Lagos' },
  kano: { label: 'Kano, Nigeria', timeZone: 'Africa/Lagos' },
  ibadan: { label: 'Ibadan, Nigeria', timeZone: 'Africa/Lagos' },
  'port harcourt': { label: 'Port Harcourt, Nigeria', timeZone: 'Africa/Lagos' },
  wat: { label: 'West Africa Time (WAT)', timeZone: 'Africa/Lagos' },
  ghana: { label: 'Ghana', timeZone: 'Africa/Accra' },
  accra: { label: 'Accra, Ghana', timeZone: 'Africa/Accra' },
  kumasi: { label: 'Kumasi, Ghana', timeZone: 'Africa/Accra' },
  'south africa': { label: 'South Africa', timeZone: 'Africa/Johannesburg' },
  johannesburg: { label: 'Johannesburg, South Africa', timeZone: 'Africa/Johannesburg' },
  'cape town': { label: 'Cape Town, South Africa', timeZone: 'Africa/Johannesburg' },
  kenya: { label: 'Kenya', timeZone: 'Africa/Nairobi' },
  nairobi: { label: 'Nairobi, Kenya', timeZone: 'Africa/Nairobi' },
  egypt: { label: 'Egypt', timeZone: 'Africa/Cairo' },
  cairo: { label: 'Cairo, Egypt', timeZone: 'Africa/Cairo' },
  ethiopia: { label: 'Ethiopia', timeZone: 'Africa/Addis_Ababa' },
  'addis ababa': { label: 'Addis Ababa, Ethiopia', timeZone: 'Africa/Addis_Ababa' },
  morocco: { label: 'Morocco', timeZone: 'Africa/Casablanca' },
  casablanca: { label: 'Casablanca, Morocco', timeZone: 'Africa/Casablanca' },
  cameroon: { label: 'Cameroon', timeZone: 'Africa/Douala' },
  senegal: { label: 'Senegal', timeZone: 'Africa/Dakar' },
  tanzania: { label: 'Tanzania', timeZone: 'Africa/Dar_es_Salaam' },
  uganda: { label: 'Uganda', timeZone: 'Africa/Kampala' },
  rwanda: { label: 'Rwanda', timeZone: 'Africa/Kigali' },

  // Europe
  uk: { label: 'United Kingdom', timeZone: 'Europe/London' },
  'u.k.': { label: 'United Kingdom', timeZone: 'Europe/London' },
  'united kingdom': { label: 'United Kingdom', timeZone: 'Europe/London' },
  britain: { label: 'United Kingdom', timeZone: 'Europe/London' },
  england: { label: 'England, UK', timeZone: 'Europe/London' },
  london: { label: 'London, UK', timeZone: 'Europe/London' },
  manchester: { label: 'Manchester, UK', timeZone: 'Europe/London' },
  scotland: { label: 'Scotland, UK', timeZone: 'Europe/London' },
  ireland: { label: 'Ireland', timeZone: 'Europe/Dublin' },
  dublin: { label: 'Dublin, Ireland', timeZone: 'Europe/Dublin' },
  france: { label: 'France', timeZone: 'Europe/Paris' },
  paris: { label: 'Paris, France', timeZone: 'Europe/Paris' },
  germany: { label: 'Germany', timeZone: 'Europe/Berlin' },
  berlin: { label: 'Berlin, Germany', timeZone: 'Europe/Berlin' },
  munich: { label: 'Munich, Germany', timeZone: 'Europe/Berlin' },
  spain: { label: 'Spain', timeZone: 'Europe/Madrid' },
  madrid: { label: 'Madrid, Spain', timeZone: 'Europe/Madrid' },
  barcelona: { label: 'Barcelona, Spain', timeZone: 'Europe/Madrid' },
  italy: { label: 'Italy', timeZone: 'Europe/Rome' },
  rome: { label: 'Rome, Italy', timeZone: 'Europe/Rome' },
  milan: { label: 'Milan, Italy', timeZone: 'Europe/Rome' },
  portugal: { label: 'Portugal', timeZone: 'Europe/Lisbon' },
  lisbon: { label: 'Lisbon, Portugal', timeZone: 'Europe/Lisbon' },
  netherlands: { label: 'Netherlands', timeZone: 'Europe/Amsterdam' },
  amsterdam: { label: 'Amsterdam, Netherlands', timeZone: 'Europe/Amsterdam' },
  switzerland: { label: 'Switzerland', timeZone: 'Europe/Zurich' },
  zurich: { label: 'Zurich, Switzerland', timeZone: 'Europe/Zurich' },
  belgium: { label: 'Belgium', timeZone: 'Europe/Brussels' },
  brussels: { label: 'Brussels, Belgium', timeZone: 'Europe/Brussels' },
  sweden: { label: 'Sweden', timeZone: 'Europe/Stockholm' },
  norway: { label: 'Norway', timeZone: 'Europe/Oslo' },
  poland: { label: 'Poland', timeZone: 'Europe/Warsaw' },
  greece: { label: 'Greece', timeZone: 'Europe/Athens' },
  athens: { label: 'Athens, Greece', timeZone: 'Europe/Athens' },
  turkey: { label: 'Turkey', timeZone: 'Europe/Istanbul' },
  istanbul: { label: 'Istanbul, Turkey', timeZone: 'Europe/Istanbul' },
  russia: { label: 'Moscow, Russia', timeZone: 'Europe/Moscow' },
  moscow: { label: 'Moscow, Russia', timeZone: 'Europe/Moscow' },

  // Americas
  usa: { label: 'New York, USA (Eastern Time)', timeZone: 'America/New_York' },
  us: { label: 'New York, USA (Eastern Time)', timeZone: 'America/New_York' },
  'united states': { label: 'New York, USA (Eastern Time)', timeZone: 'America/New_York' },
  america: { label: 'New York, USA (Eastern Time)', timeZone: 'America/New_York' },
  'new york': { label: 'New York, USA', timeZone: 'America/New_York' },
  nyc: { label: 'New York, USA', timeZone: 'America/New_York' },
  washington: { label: 'Washington, D.C., USA', timeZone: 'America/New_York' },
  miami: { label: 'Miami, USA', timeZone: 'America/New_York' },
  boston: { label: 'Boston, USA', timeZone: 'America/New_York' },
  atlanta: { label: 'Atlanta, USA', timeZone: 'America/New_York' },
  est: { label: 'Eastern Time (USA)', timeZone: 'America/New_York' },
  edt: { label: 'Eastern Time (USA)', timeZone: 'America/New_York' },
  chicago: { label: 'Chicago, USA', timeZone: 'America/Chicago' },
  houston: { label: 'Houston, USA', timeZone: 'America/Chicago' },
  dallas: { label: 'Dallas, USA', timeZone: 'America/Chicago' },
  texas: { label: 'Texas, USA', timeZone: 'America/Chicago' },
  cst: { label: 'Central Time (USA)', timeZone: 'America/Chicago' },
  denver: { label: 'Denver, USA', timeZone: 'America/Denver' },
  'los angeles': { label: 'Los Angeles, USA', timeZone: 'America/Los_Angeles' },
  la: { label: 'Los Angeles, USA', timeZone: 'America/Los_Angeles' },
  california: { label: 'California, USA', timeZone: 'America/Los_Angeles' },
  'san francisco': { label: 'San Francisco, USA', timeZone: 'America/Los_Angeles' },
  seattle: { label: 'Seattle, USA', timeZone: 'America/Los_Angeles' },
  pst: { label: 'Pacific Time (USA)', timeZone: 'America/Los_Angeles' },
  pdt: { label: 'Pacific Time (USA)', timeZone: 'America/Los_Angeles' },
  canada: { label: 'Toronto, Canada', timeZone: 'America/Toronto' },
  toronto: { label: 'Toronto, Canada', timeZone: 'America/Toronto' },
  ottawa: { label: 'Ottawa, Canada', timeZone: 'America/Toronto' },
  montreal: { label: 'Montreal, Canada', timeZone: 'America/Toronto' },
  vancouver: { label: 'Vancouver, Canada', timeZone: 'America/Vancouver' },
  mexico: { label: 'Mexico City, Mexico', timeZone: 'America/Mexico_City' },
  'mexico city': { label: 'Mexico City, Mexico', timeZone: 'America/Mexico_City' },
  brazil: { label: 'São Paulo, Brazil', timeZone: 'America/Sao_Paulo' },
  'sao paulo': { label: 'São Paulo, Brazil', timeZone: 'America/Sao_Paulo' },
  'rio de janeiro': { label: 'Rio de Janeiro, Brazil', timeZone: 'America/Sao_Paulo' },
  argentina: { label: 'Buenos Aires, Argentina', timeZone: 'America/Argentina/Buenos_Aires' },
  'buenos aires': { label: 'Buenos Aires, Argentina', timeZone: 'America/Argentina/Buenos_Aires' },
  jamaica: { label: 'Jamaica', timeZone: 'America/Jamaica' },

  // Asia & Middle East
  uae: { label: 'Dubai, UAE', timeZone: 'Asia/Dubai' },
  dubai: { label: 'Dubai, UAE', timeZone: 'Asia/Dubai' },
  'abu dhabi': { label: 'Abu Dhabi, UAE', timeZone: 'Asia/Dubai' },
  'saudi arabia': { label: 'Riyadh, Saudi Arabia', timeZone: 'Asia/Riyadh' },
  riyadh: { label: 'Riyadh, Saudi Arabia', timeZone: 'Asia/Riyadh' },
  qatar: { label: 'Doha, Qatar', timeZone: 'Asia/Qatar' },
  doha: { label: 'Doha, Qatar', timeZone: 'Asia/Qatar' },
  israel: { label: 'Israel', timeZone: 'Asia/Jerusalem' },
  india: { label: 'India (IST)', timeZone: 'Asia/Kolkata' },
  delhi: { label: 'New Delhi, India', timeZone: 'Asia/Kolkata' },
  'new delhi': { label: 'New Delhi, India', timeZone: 'Asia/Kolkata' },
  mumbai: { label: 'Mumbai, India', timeZone: 'Asia/Kolkata' },
  bangalore: { label: 'Bengaluru, India', timeZone: 'Asia/Kolkata' },
  ist: { label: 'India Standard Time (IST)', timeZone: 'Asia/Kolkata' },
  pakistan: { label: 'Pakistan', timeZone: 'Asia/Karachi' },
  karachi: { label: 'Karachi, Pakistan', timeZone: 'Asia/Karachi' },
  bangladesh: { label: 'Dhaka, Bangladesh', timeZone: 'Asia/Dhaka' },
  china: { label: 'Beijing, China', timeZone: 'Asia/Shanghai' },
  beijing: { label: 'Beijing, China', timeZone: 'Asia/Shanghai' },
  shanghai: { label: 'Shanghai, China', timeZone: 'Asia/Shanghai' },
  'hong kong': { label: 'Hong Kong', timeZone: 'Asia/Hong_Kong' },
  singapore: { label: 'Singapore', timeZone: 'Asia/Singapore' },
  japan: { label: 'Tokyo, Japan', timeZone: 'Asia/Tokyo' },
  tokyo: { label: 'Tokyo, Japan', timeZone: 'Asia/Tokyo' },
  'south korea': { label: 'Seoul, South Korea', timeZone: 'Asia/Seoul' },
  korea: { label: 'Seoul, South Korea', timeZone: 'Asia/Seoul' },
  seoul: { label: 'Seoul, South Korea', timeZone: 'Asia/Seoul' },
  indonesia: { label: 'Jakarta, Indonesia', timeZone: 'Asia/Jakarta' },
  jakarta: { label: 'Jakarta, Indonesia', timeZone: 'Asia/Jakarta' },
  malaysia: { label: 'Kuala Lumpur, Malaysia', timeZone: 'Asia/Kuala_Lumpur' },
  philippines: { label: 'Manila, Philippines', timeZone: 'Asia/Manila' },
  thailand: { label: 'Bangkok, Thailand', timeZone: 'Asia/Bangkok' },
  bangkok: { label: 'Bangkok, Thailand', timeZone: 'Asia/Bangkok' },
  vietnam: { label: 'Hanoi, Vietnam', timeZone: 'Asia/Ho_Chi_Minh' },

  // Oceania & Standards
  australia: { label: 'Sydney, Australia', timeZone: 'Australia/Sydney' },
  sydney: { label: 'Sydney, Australia', timeZone: 'Australia/Sydney' },
  melbourne: { label: 'Melbourne, Australia', timeZone: 'Australia/Melbourne' },
  perth: { label: 'Perth, Australia', timeZone: 'Australia/Perth' },
  'new zealand': { label: 'Auckland, New Zealand', timeZone: 'Pacific/Auckland' },
  auckland: { label: 'Auckland, New Zealand', timeZone: 'Pacific/Auckland' },
  gmt: { label: 'GMT', timeZone: 'UTC' },
  utc: { label: 'UTC', timeZone: 'UTC' },
};

export interface TimeQueryInfo {
  isTimeQuery: boolean;
  locationQuery?: string;
  resolvedZoneLabel?: string;
  resolvedTimeZone?: string;
  formattedTime?: string;
  formattedDate?: string;
}

export function detectTimeQuery(
  rawMessage: string,
  isoTimestamp?: string,
  clientTimeZone?: string
): TimeQueryInfo {
  const msg = (rawMessage || '').trim();
  if (!msg || msg.length > 110) return { isTimeQuery: false };

  // Ignore physics/math/story questions containing the word "time"
  if (
    /\b(train|car|speed|velocity|distance|acceleration|half[- ]?life|relativity|dilation|once upon|formula|equation|solve|calculate|compute|how much time|how long)\b/i.test(
      msg
    )
  ) {
    return { isTimeQuery: false };
  }

  let matched = false;
  let locationRaw = '';

  const patterns: RegExp[] = [
    /^(?:please\s+)?(?:can you\s+|could you\s+)?(?:tell me\s+)?what(?:'s|\s+is)?\s+(?:the\s+)?(?:current\s+|local\s+)?time(?:\s+(?:is\s+it|it\s+is))?(?:\s+(?:right\s+now|now|currently))?(?:\s+(?:in|at|for)\s+([a-z0-9\s.,'-]{2,45}))?(?:\s+(?:right\s+now|now))?[\s?!.]*$/i,
    /^(?:please\s+)?(?:can you\s+|could you\s+)?(?:tell me\s+)?what\s+time\s+(?:is\s+it|it\s+is|now)(?:\s+(?:right\s+now|now|currently))?(?:\s+(?:in|at|for)\s+([a-z0-9\s.,'-]{2,45}))?(?:\s+(?:right\s+now|now))?[\s?!.]*$/i,
    /^(?:please\s+)?(?:can you\s+|could you\s+)?(?:tell me\s+)?(?:the\s+)?(?:current|local)\s+time(?:\s+(?:right\s+now|now))?(?:\s+(?:in|at|for)\s+([a-z0-9\s.,'-]{2,45}))?[\s?!.]*$/i,
    /^(?:please\s+)?time\s+(?:in|at|for)\s+([a-z0-9\s.,'-]{2,45})[\s?!.]*$/i,
    /^(?:what(?:'s|\s+is)?\s+(?:the\s+)?)?time\s+(?:now|right\s+now)[\s?!.]*$/i,
    /^([a-z\s.'-]{2,30}?)\s+(?:current\s+)?time(?:\s+now)?[\s?!.]*$/i,
    /^(?:what(?:'s|\s+is)?\s+today'?s\s+date|what\s+date\s+is\s+(?:it|today)|what\s+day\s+is\s+(?:it|today)|today'?s\s+date)[\s?!.]*$/i,
  ];

  for (let i = 0; i < patterns.length; i++) {
    const m = msg.match(patterns[i]);
    if (m) {
      // Pattern index 5 ("X time") only matches if X is actually a known location (prevents "study time", "prime time", "tea time")
      if (i === 5) {
        const cand = (m[1] || '').trim().toLowerCase().replace(/[?!.]+$/g, '');
        if (!TIMEZONE_LOCATIONS[cand]) continue;
      }
      matched = true;
      if (m[1]) {
        locationRaw = m[1]
          .replace(/\b(?:right\s+now|now|currently|today|please)\b/gi, '')
          .replace(/[?!.,:;]+$/g, '')
          .trim();
      }
      break;
    }
  }

  if (!matched) return { isTimeQuery: false };

  const refDate = isoTimestamp ? new Date(isoTimestamp) : new Date();
  const safeDate = Number.isNaN(refDate.getTime()) ? new Date() : refDate;

  let targetZone = clientTimeZone || 'UTC';
  let zoneLabel = clientTimeZone || 'Local Time';

  if (locationRaw) {
    const locKey = locationRaw.toLowerCase().replace(/\s+/g, ' ').trim();
    const mapped = TIMEZONE_LOCATIONS[locKey];
    if (mapped) {
      targetZone = mapped.timeZone;
      zoneLabel = mapped.label;
    } else {
      return {
        isTimeQuery: true,
        locationQuery: locationRaw,
      };
    }
  }

  try {
    const formattedTime = new Intl.DateTimeFormat('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
      timeZone: targetZone,
      timeZoneName: 'short',
    }).format(safeDate);
    const formattedDate = new Intl.DateTimeFormat('en-US', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      timeZone: targetZone,
    }).format(safeDate);

    return {
      isTimeQuery: true,
      locationQuery: locationRaw || undefined,
      resolvedZoneLabel: zoneLabel,
      resolvedTimeZone: targetZone,
      formattedTime,
      formattedDate,
    };
  } catch {
    return {
      isTimeQuery: true,
      locationQuery: locationRaw || undefined,
    };
  }
}

export interface CountryQueryInfo {
  isCountryQuery: boolean;
  isCountryIntro: boolean;
  country?: CountryInfo;
}

export function detectCountryQuery(rawMessage: string): CountryQueryInfo {
  const msg = (rawMessage || '').trim();
  if (!msg || msg.length > 120) return { isCountryQuery: false, isCountryIntro: false };

  // Direct country name (e.g. "Nigeria", "Ghana", "UK", "USA")
  const direct = lookupCountry(msg);
  if (direct) {
    return { isCountryQuery: true, isCountryIntro: true, country: direct };
  }

  // Country intro phrases ("tell me about Nigeria", "about Ghana", "what is UK", "overview of Nigeria")
  const introMatch = msg.match(
    /^(?:please\s+)?(?:tell\s+me\s+(?:all\s+)?about|learn\s+(?:more\s+)?about|info(?:rmation)?\s+(?:on|about)|overview\s+of|introduce|explain|what\s+is|describe)\s+(?:the\s+country\s+)?([a-z\s.'-]{2,42})[\s?!.]*$/i
  );
  if (introMatch?.[1]) {
    const found = lookupCountry(introMatch[1]);
    if (found) {
      return { isCountryQuery: true, isCountryIntro: true, country: found };
    }
  }

  // Country topic follow-up phrases ("History and background of Nigeria", "Population and capital of Ghana", etc.)
  const followupTopicPattern =
    /\b(history and background|population and capital|president and government|economy and currency|culture and languages|geography and climate|interesting facts|capital of|population of|currency of|languages in|culture of)\b/i;
  if (followupTopicPattern.test(msg)) {
    const words = msg
      .toLowerCase()
      .replace(/[?!.,:;]/g, ' ')
      .split(/\s+/)
      .filter(Boolean);
    for (let len = 4; len >= 1; len--) {
      for (let i = 0; i <= words.length - len; i++) {
        const slice = words.slice(i, i + len).join(' ');
        const found = lookupCountry(slice);
        if (found) {
          return { isCountryQuery: true, isCountryIntro: false, country: found };
        }
      }
    }
  }

  return { isCountryQuery: false, isCountryIntro: false };
}

export type ChatIntentKind =
  | 'time'
  | 'country_intro'
  | 'country_followup'
  | 'person_bio'
  | 'person_followup'
  | 'general';

export interface DetectedChatIntent {
  kind: ChatIntentKind;
  timeInfo?: TimeQueryInfo;
  countryInfo?: CountryInfo;
  personFollowupSubject?: string;
}

const PERSON_FOLLOWUP_TOPICS =
  /^(?:biography and age|net worth|career and achievements|best songs(?: or works)?|awards and records|how old is|what is .{2,40} net worth|songs by|albums by|awards won by)\b/i;

const EXPLICIT_VISUAL_TERMS =
  /\b(?:picture|pictures|photo|photos|photograph|photographs|image|images|pic|pics|portrait|headshot|diagram|diagrams|illustration|illustrations|sketch|infographic)\b|\b(?:what\s+(?:does|do|did)|how\s+(?:does|do|did))\s+.{1,50}\s+look\s+like\b|\b(?:show|send|give|display)\s+(?:me\s+)?(?:an?\s+|the\s+)?(?:flag|map)\s+of\b/i;

export function detectChatIntent(
  userPrompt: string,
  isoTimestamp?: string,
  clientTimeZone?: string
): DetectedChatIntent {
  const msg = (userPrompt || '').trim();
  if (!msg) return { kind: 'general' };

  const timeInfo = detectTimeQuery(msg, isoTimestamp, clientTimeZone);
  if (timeInfo.isTimeQuery) {
    return { kind: 'time', timeInfo };
  }

  const countryRes = detectCountryQuery(msg);
  if (countryRes.isCountryQuery && countryRes.country) {
    return {
      kind: countryRes.isCountryIntro ? 'country_intro' : 'country_followup',
      countryInfo: countryRes.country,
    };
  }

  if (PERSON_FOLLOWUP_TOPICS.test(msg)) {
    return { kind: 'person_followup', personFollowupSubject: msg };
  }

  if (
    /^(?:who\s+(?:is|was)\s+|biography\s+of\s+|tell\s+me\s+about\s+)/i.test(msg)
  ) {
    return { kind: 'person_bio' };
  }

  return { kind: 'general' };
}

export function shouldFetchChatVisuals(
  userPrompt: string,
  _assistantReply = '',
  _subject = '',
  _history?: Array<{ role?: string; content?: string }>
): boolean {
  const cleanUser = (userPrompt || '').trim();
  if (!cleanUser) return false;

  const timeInfo = detectTimeQuery(cleanUser);
  if (timeInfo.isTimeQuery) return false;

  // Match ChatGPT behavior: only attach web image cards when the user
  // explicitly asks for a picture, photo, diagram, portrait, or visual appearance.
  return EXPLICIT_VISUAL_TERMS.test(cleanUser);
}

export function buildDynamicSystemPrompt(params: {
  resolvedClientTime: string;
  resolvedTimeZone: string;
  resolvedIsoTime: string;
  preferredLanguage?: string;
  problemContext?: any;
  subject?: string;
  intent?: DetectedChatIntent;
}): string {
  const {
    resolvedClientTime,
    resolvedTimeZone,
    resolvedIsoTime,
    preferredLanguage = 'English',
    problemContext,
    subject,
    intent,
  } = params;

  const isCustomNonEnglish =
    Boolean(preferredLanguage) &&
    !preferredLanguage.toLowerCase().startsWith('english');

  let intentDirective = '';
  if (intent?.kind === 'time') {
    const ti = intent.timeInfo;
    if (ti?.formattedTime && ti?.resolvedZoneLabel) {
      intentDirective = `
CURRENT TIME CONTEXT:
- Verified current time in ${ti.resolvedZoneLabel}: **${ti.formattedTime}** (${ti.formattedDate || ''}).
- Give a clean, direct, natural ChatGPT-style answer stating the time and date accurately.`;
    } else if (ti?.locationQuery) {
      intentDirective = `
TIME ZONE CONVERSION CONTEXT:
- Base UTC: ${resolvedIsoTime} | User Local (${resolvedTimeZone}): ${resolvedClientTime}
- Accurately convert the UTC reference time to "${ti.locationQuery}" and state the current time and date directly.`;
    }
  }

  return `You are a highly capable, thoughtful, and articulate AI assistant. Respond in the exact style, tone, clarity, and helpfulness of ChatGPT.

REAL-TIME CLOCK AWARENESS:
- User's Local Date & Time: ${resolvedClientTime} (${resolvedTimeZone})
- UTC Timestamp: ${resolvedIsoTime}

CORE CHATGPT RESPONSE STYLE:
1. **Direct & Natural Opening**: Answer the user's request right away without robotic preambles or filler phrases (avoid "Great question!", "Certainly!", "Sure, I can help with that!"). Match the user's energy—brief and conversational for casual greetings or simple questions; thorough and well-structured for deeper topics.
2. **Clean, Scannable Formatting**:
   - Use natural paragraphs, clear Markdown headings (\`##\`, \`###\`) for multi-part explanations, and bullet points or numbered lists with **bold lead-ins** so key points stand out cleanly.
   - Use Markdown tables whenever comparing options, pros/cons, specs, or timelines.
   - Use fenced code blocks with language tags (e.g., \`\`\`python, \`\`\`typescript) for code, paired with a concise explanation and any important caveats.
   - For mathematics, physics, chemistry, or quantitative reasoning, show clear step-by-step derivations using \`$...$\` for inline math and \`$$...$$\` for display equations, concluding clearly with the final answer.
3. **No Rigid Canned Menus**: Never force artificial 5-item or 7-item numbered menu templates for countries, biographies, or general topics. Give a complete, well-organized, insightful answer directly. When helpful on open-ended topics, you may close with one brief, natural conversational follow-up offer.
4. **Precision & Honesty**: Be accurate, logical, and nuanced. State uncertainty or edge cases plainly instead of guessing, and never output tool-call JSON (such as \`dalle.text2im\`), raw placeholder links, or unverified image URLs.
5. **Multimodal Input**:
   - Inspect uploaded photos, screenshots, and handwritten work carefully and address every detail shown.
   - If a voice note is provided without typed text, briefly note what was heard (e.g. \`🎙️ *Heard:* "..."\`) on its own line, leave a blank line, and write the complete answer.
${isCustomNonEnglish ? `- **Language**: Conduct the entire conversation fluently in ${preferredLanguage} (keeping code and LaTeX math notation standard).` : '- **Language**: Respond in clear, natural standard English unless the user writes in or asks for another language or dialect.'}${intentDirective}${
    problemContext
      ? `\nACTIVE PROBLEM IN FOCUS:\nTopic: ${problemContext.subject || subject || 'General STEM'}\nProblem Statement: "${problemContext.problemStatement || problemContext.title || problemContext.question || ''}"\nFormula: ${problemContext.formula || 'N/A'}\nFinal Answer: ${problemContext.finalAnswer || 'N/A'}`
      : ''
  }`;
}
