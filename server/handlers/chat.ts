import { GoogleGenAI, ThinkingLevel } from '@google/genai';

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

  const direct = lookupCountry(msg);
  if (direct) {
    return { isCountryQuery: true, isCountryIntro: true, country: direct };
  }

  const introMatch = msg.match(
    /^(?:please\s+)?(?:tell\s+me\s+(?:all\s+)?about|learn\s+(?:more\s+)?about|info(?:rmation)?\s+(?:on|about)|overview\s+of|introduce|explain|what\s+is|describe)\s+(?:the\s+country\s+)?([a-z\s.'-]{2,42})[\s?!.]*$/i
  );
  if (introMatch?.[1]) {
    const found = lookupCountry(introMatch[1]);
    if (found) {
      return { isCountryQuery: true, isCountryIntro: true, country: found };
    }
  }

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

  if (/^(?:who\s+(?:is|was)\s+|biography\s+of\s+|tell\s+me\s+about\s+)/i.test(msg)) {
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
      ? `\nACTIVE PROBLEM: ${problemContext.subject || subject || 'STEM'} — "${problemContext.problemStatement || problemContext.title || problemContext.question || ''}" | Formula: ${problemContext.formula || 'N/A'} | Answer: ${problemContext.finalAnswer || 'N/A'}`
      : ''
  }`;
}


export type VisualMediaAuthenticityType =
  | 'Real Photograph'
  | 'Microscopic Image'
  | 'Medical Illustration'
  | 'Anatomical Diagram'
  | 'Scientific Diagram'
  | '3D Render / Model';

export interface ChatExplanationImage {
  url: string;
  caption: string;
  sourceName: string;
  sourceUrl?: string;
  fallbackUrls?: string[];
  mediaType?: VisualMediaAuthenticityType;
  explanationStep?: string;
}

export interface ChatExplanationVideo {
  title: string;
  description: string;
  sourceName: string;
  originalUrl: string;
  videoUrl?: string;
  videoSources?: Array<{ url: string; mime: string; width?: number; height?: number }>;
  posterUrl?: string;
  videoKind?: string;
}

export interface ChatVisualMediaBundle {
  images: ChatExplanationImage[];
  videos: ChatExplanationVideo[];
}

const CHAT_VISUAL_MEDIA_CACHE = new Map<
  string,
  { value: ChatVisualMediaBundle; expiresAt: number }
>();

function getCachedVisualBundle(key: string): ChatVisualMediaBundle | null {
  const hit = CHAT_VISUAL_MEDIA_CACHE.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    CHAT_VISUAL_MEDIA_CACHE.delete(key);
    return null;
  }
  return hit.value;
}

function setCachedVisualBundle(key: string, value: ChatVisualMediaBundle, ttlMs = 15 * 60 * 1000) {
  if (CHAT_VISUAL_MEDIA_CACHE.size >= 150) {
    const oldest = CHAT_VISUAL_MEDIA_CACHE.keys().next().value;
    if (oldest !== undefined) CHAT_VISUAL_MEDIA_CACHE.delete(oldest);
  }
  CHAT_VISUAL_MEDIA_CACHE.set(key, { value, expiresAt: Date.now() + ttlMs });
}

const CHAT_IMG_HEADERS = {
  'User-Agent': 'SciVerse-VisualTutor/2.0 (https://sciverse.app)',
  Accept: 'application/json',
};

const TRIVIAL_CHAT_PATTERN =
  /^(hi|hey|hello|yo|sup|good\s+(morning|afternoon|evening|night)|thanks|thank you|thx|ok|okay|cool|nice|great|bye|goodbye|how are you|who are you|what is your name|what time is it|what is the time|what is today'?s date|test|testing)[\s!?.]*$/i;

const NON_VISUAL_TASK_PATTERN =
  /^(?:please\s+)?(?:solve|calculate|compute|evaluate|simplify|factor|expand|differentiate|integrate)\s+[\d\s+\-*/^=().,xXyYzZaAbBcC]+[\s?!.]*$|^[\d\s+\-*/^=().,xXyY]+$|^(?:translate|proofread|paraphrase|rewrite|fix grammar|correct grammar|check spelling)\b/i;

const PURE_CODE_ONLY_PATTERN =
  /\b(debug this|fix this (code|bug|error)|write a (python|javascript|typescript|java|c\+\+|sql|bash|html|css|react) (function|script|query|component|snippet)|refactor this|regex for|unit test for|typescript error|syntax error)\b/i;

const EXPLICIT_VISUAL_REQUEST_PATTERN =
  /\b(show\s+me|send\s+me|give\s+me|display|find|draw|generate|create|picture|pictures|photo|photos|image|images|diagram|diagrams|illustration|illustrations|sketch|look\s+like|looks\s+like|appearance|video|videos|animation|anatomy|organ|organs|tissue|tissues|bone|bones|muscle|muscles|artery|arteries|vein|veins|blood\s+flow|animal|animals|wildlife|species|planet|planets|galaxy|galaxies|black\s*holes?|nebulae?|solar\s+system|photosynthesis|cell|cells|mitochondria|mitochondrion|chloroplast|nucleus|ribosome|heart|lung|lungs|brain|kidney|nephron|liver|stomach|intestine|pancreas|spleen|thyroid|skeleton|femur|skull|spine|vertebra|neuron|synapse|alveoli|trachea|diaphragm|eye|retina|ear|cochlea|skin|epidermis|lymph|volcano|volcanoes|molecule|molecules|crystal|crystals)\b/i;

const BIOLOGY_OR_ANATOMY_PATTERN =
  /\b(anatomy|physiology|organ|organs|tissue|histology|microscop|cell|cells|mitochondri|chloroplast|ribosome|golgi|endoplasmic|lysosome|nucleus|membrane|dna|rna|chromosome|mitosis|meiosis|osmosis|diffusion|heart|cardiac|atrium|ventricle|valve|aorta|artery|arteries|vein|veins|capillary|capillaries|blood\s+flow|circulation|circulatory|digestive|digestion|lung|lungs|alveoli|trachea|bronch|diaphragm|respirat|brain|cerebrum|cerebellum|medulla|neuron|synapse|axon|dendrite|myelin|spinal\s+cord|nervous\s+system|kidney|renal|nephron|glomerulus|bowman|ureter|bladder|liver|hepatic|gallbladder|bile|stomach|gastric|oesophagus|esophagus|intestine|duodenum|ileum|villi|colon|pancreas|insulin|spleen|bone|skeletal|femur|humerus|skull|cranium|ribcage|vertebra|spine|cartilage|joint|marrow|muscle|muscular|sarcomere|actin|myosin|biceps|triceps|tendon|ligament|endocrine|pituitary|thyroid|adrenal|lymph|lymphatic|immune|eye|retina|cornea|ear|cochlea|skin|integument|epidermis|dermis|reproduct|ovary|uterus|placenta|testis|sperm|flower|stamen|stoma|xylem|phloem|photosynthesis)\b/i;

const ASTRONOMY_PATTERN =
  /\b(black\s*holes?|galaxy|galaxies|nebula|nebulae|planet|planets|mars|jupiter|saturn|venus|mercury|uranus|neptune|pluto|solar\s+system|sun|moon|eclipse|eclipses|supernova|supernovae|comet|comets|asteroid|asteroids|telescope|hubble|james\s+webb|jwst|astronaut|space|cosmos|milky\s+way|exoplanet|exoplanets|star|stars|aurora|constellation|orbit|gravity|relativity|spacetime|neutron\s+star|quasar)\b/i;

const BAD_CHAT_IMAGE_PATTERN =
  /\b(icon|logo|favicon|flag of|coat of arms|emblem|seal of|signature|qr code|barcode|placeholder|blank map|locator map|album cover|movie poster|screenshot|ui mockup|wikimedia logo|commons-logo|disambig|ai-generated|midjourney|dall-e|stable diffusion|woodcut|ancient chinese|etching|caricature|cartoon|window book|lapbook)\b/i;

export async function fetchJsonSafe(url: string, timeoutMs = 2200): Promise<any> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(url, { signal: ctrl.signal, headers: CHAT_IMG_HEADERS });
    if (!r.ok) return null;
    return await r.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export function normalizeMediaCdnUrl(rawUrl: string): string {
  const u = String(rawUrl || '').trim();
  if (!u) return '';
  if (/^https?:\/\/[^/]*wikimedia\.org/i.test(u)) {
    return u.replace(/^http:\/\//i, 'https://').split('?')[0];
  }
  return u.replace(/^http:\/\//i, 'https://');
}

export function isTrustedFastCdn(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return (
      host === 'upload.wikimedia.org' ||
      host === 'thumb.wikimedia.org' ||
      host === 'openi.nlm.nih.gov' ||
      host === 'iiif.wellcomecollection.org' ||
      host.endsWith('.inaturalist.org') ||
      host === 'inaturalist-open-data.s3.amazonaws.com' ||
      host === 'images-assets.nasa.gov'
    );
  } catch {
    return false;
  }
}

export async function verifyLiveImageUrl(url: string, timeoutMs = 1100): Promise<boolean> {
  if (!url || !/^https?:\/\//i.test(url)) return false;
  if (isTrustedFastCdn(url)) return true;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(url, {
      method: 'HEAD',
      redirect: 'follow',
      signal: ctrl.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; SciVerseVisualTutor/2.0; https://sciverse.app)',
      },
    });
    if (r.ok) {
      const ct = (r.headers.get('content-type') || '').toLowerCase();
      if (ct.startsWith('image/') || !ct) return true;
    }
    if (r.status === 405 || r.status === 403) {
      const ctrl2 = new AbortController();
      const t2 = setTimeout(() => ctrl2.abort(), 1600);
      try {
        const rg = await fetch(url, {
          method: 'GET',
          redirect: 'follow',
          signal: ctrl2.signal,
          headers: {
            'User-Agent': 'Mozilla/5.0 (compatible; SciVerseVisualTutor/2.0; https://sciverse.app)',
            Range: 'bytes=0-1023',
          },
        });
        const ct2 = (rg.headers.get('content-type') || '').toLowerCase();
        return rg.ok && (ct2.startsWith('image/') || !ct2);
      } finally {
        clearTimeout(t2);
      }
    }
    return false;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}



function extractFilenameFromUrl(url: string): string {
  try {
    const pathname = decodeURIComponent(new URL(url).pathname);
    const segs = pathname.split('/').filter(Boolean);
    const last = segs[segs.length - 1] || '';
    const clean = last.replace(/^\d+px-/, '');
    return clean.replace(/_/g, ' ').trim();
  } catch {
    return '';
  }
}

export function classifyScientificMediaType(meta: {
  mime?: string;
  title?: string;
  fileName?: string;
  description?: string;
  sourceName?: string;
  url?: string;
}): VisualMediaAuthenticityType {
  const mime = (meta.mime || '').toLowerCase();
  const text = `${meta.title || ''} ${meta.fileName || ''} ${meta.description || ''} ${meta.url || ''}`.toLowerCase();

  const isSvgDerived = mime === 'image/svg+xml' || /\.svg(?:\/|\?|$|\.)/i.test(meta.url || '');

  if (
    /\b(microscop|micrograph|afm\b|atomic force|histolog|h&e|hematoxylin|eosin|stained|immunofluorescen|confocal|scanning electron|transmission electron|\bsem\b|\btem\b|smear|magnification|\b\d{2,4}x\b)\b/i.test(
      text
    )
  ) {
    return 'Microscopic Image';
  }

  if (
    isSvgDerived ||
    /\b(diagram|schematic|scheme|pathway|cycle|chart|labeled|labelled|numlabels|esquema|flowchart|cross[- ]section)\b/i.test(
      text
    )
  ) {
    return /\b(anatomy|anatomical|medical|organ|heart|lung|kidney|brain|neuron|vein|artery|muscle|bone|cell|digestive|nephron|blausen|openstax|histolog)\b/i.test(
      text
    )
      ? 'Anatomical Diagram'
      : 'Scientific Diagram';
  }

  if (
    /\b(3d|three[- ]dimensional|volumetric|surface\s+rendering|bodyparts3d|anatomography|vtk|mesh|segmented\s+3d|cad\s+model|anatomical\s+model)\b/i.test(
      text
    )
  ) {
    return '3D Render / Model';
  }

  if (
    /\b(autopsy|dissect|cadaver|specimen|gross\s+anatomy|real\s+human|photo\b|photograph|endoscop|laparoscop|coronary\s+vessels|mri\b|radiograph|x-ray)\b/i.test(
      text
    ) &&
    !/\b(diagram|schema|schematic|openstax|blausen|vector|illustration|drawing|sketch|exterior\s+view)\b/i.test(text)
  ) {
    return 'Real Photograph';
  }

  if (
    !/\b(photo|photograph|autopsy|dissect|cadaver)\b/i.test(`${meta.title || ''} ${meta.fileName || ''}`) &&
    (/\b(openstax|blausen|gray'?s|illustration|artwork|plate|drawing|painted|nci\s+visuals|medical\s+art|anterior\s+exterior\s+view|posterior\s+view|internal\s+anatomy)\b/i.test(
      text
    ) ||
      (meta.sourceName || '').includes('OpenStax') ||
      (meta.sourceName || '').includes('Wellcome'))
  ) {
    return 'Medical Illustration';
  }

  if ((meta.sourceName || '').includes('iNaturalist') || (meta.sourceName || '').includes('NASA')) {
    return 'Real Photograph';
  }

  if (mime === 'image/png' || /\.png(\?|$)/i.test(meta.url || '')) {
    if (/\b(anatomy|structure|system|organ|cell|bone|muscle|nephron|heart|kidney|brain|lung|liver)\b/i.test(text)) {
      return 'Anatomical Diagram';
    }
    if (
      !/\b(born\s+\d{4}|portrait|daguerreotype|singer|actress|actor|writer|author|president|politician|scientist|physicist|chemist)\b/i.test(
        text
      ) &&
      /\b(diagram|chart|layers|cutaway|earth|wave|orbit|circuit|newton|atom|molecule)\b/i.test(text)
    ) {
      return 'Scientific Diagram';
    }
  }

  return 'Real Photograph';
}

const CHAT_MODEL_COOLDOWN_UNTIL = new Map<string, number>();

function isDailyQuotaError(err: any): boolean {
  const msg = String(err?.message || err || '');
  return /PerDay|GenerateRequestsPerDay|daily/i.test(msg);
}

function isTransient503Error(err: any): boolean {
  const msg = String(err?.message || err || '');
  return Number(err?.status) === 503 || /503|UNAVAILABLE|high demand|overloaded/i.test(msg);
}

function isChatModelCooled(model: string): boolean {
  const until = CHAT_MODEL_COOLDOWN_UNTIL.get(model);
  if (!until) return false;
  if (Date.now() > until) {
    CHAT_MODEL_COOLDOWN_UNTIL.delete(model);
    return false;
  }
  return true;
}

function recordChatModelError(model: string, err: any) {
  const msg = String(err?.message || err || '');
  const status = Number(err?.status || err?.code || 0);
  if (
    status === 404 ||
    /404|NOT_FOUND|is not found|not supported/i.test(msg) ||
    isDailyQuotaError(err)
  ) {
    CHAT_MODEL_COOLDOWN_UNTIL.set(model, Date.now() + 15 * 60 * 1000);
  } else if (/429|RESOURCE_EXHAUSTED|quota|rate[- ]?limit/i.test(msg) || status === 429) {
    CHAT_MODEL_COOLDOWN_UNTIL.set(model, Date.now() + 20 * 1000);
  } else if (/timeout/i.test(msg)) {
    CHAT_MODEL_COOLDOWN_UNTIL.set(model, Date.now() + 30 * 1000);
  } else if (isTransient503Error(err)) {
    CHAT_MODEL_COOLDOWN_UNTIL.set(model, Date.now() + 10 * 1000);
  }
}



function extractTopicFromReply(assistantReply: string): string {
  const reply = (assistantReply || '').trim();
  if (!reply) return '';

  // 1. Voice note transcript pattern: 🎙️ *Heard:* "..."
  const heardMatch = reply.match(/\*Heard:\*\s*["“]([^"”\n]{3,120})["”]/i);
  if (heardMatch?.[1]) return heardMatch[1].trim();

  // 2. First clean Markdown heading that isn't generic boilerplate
  const headingMatches = reply.match(/^#{1,4}\s+([^\n]{3,80})$/gim) || [];
  for (const h of headingMatches) {
    const clean = h.replace(/^#{1,4}\s+/, '').replace(/[*_`]/g, '').trim();
    if (
      clean.length >= 3 &&
      !/^(overview|introduction|summary|conclusion|step\s*\d+|key\s+(points|takeaways)|how\s+it\s+works|example|definition)[\s:]*$/i.test(
        clean
      )
    ) {
      return clean.replace(/[:\-–—]+$/, '').trim();
    }
  }

  // 3. First prominent bold phrase that isn't a step label
  const boldMatches = reply.match(/\*\*([A-Za-z][A-Za-z0-9\s'-]{2,48})\*\*/g) || [];
  for (const b of boldMatches) {
    const clean = b.replace(/\*\*/g, '').replace(/[:]+$/, '').trim();
    if (
      clean.length >= 3 &&
      !/^(step\s*\d+|note|tip|warning|summary|example|answer|final answer|direct answer|light reactions?|dark reactions?|key points?)$/i.test(
        clean
      )
    ) {
      return clean;
    }
  }

  return '';
}

const WHO_PERSON_QUESTION_PATTERN =
  /^(?:please\s+|hey\s+|hi\s+|hello\s+)?(?:tell\s+me\s+|can\s+you\s+tell\s+me\s+|do\s+you\s+know\s+)?who\s+(?:is|was|are|were|be|invented|discovered|created|founded|wrote|authored|painted|composed|built|designed|developed|formulated|proposed|won|leads?|rules?)\b/i;

const ROLE_PHRASE_PATTERN =
  /\b(?:current|first|former|new|present|recent|greatest|famous|richest|tallest|youngest|oldest)?\s*(?:president|prime\s+minister|vice\s+president|governor|king|queen|emperor|pharaoh|pope|founder|co-?founder|ceo|inventor|discoverer|author|writer|creator|director|chairman|chancellor|leader|minister|winner|architect|pioneer)\s+(?:of|who|for|behind|in)\b/i;

const VAGUE_VISUAL_FOLLOWUP_PATTERN =
  /^(?:it|this|that|them|they|he|she|him|her|his|hers|their|this person|that person|the person|(?:his|her|their)\s+(?:picture|photo|photograph|image|portrait|pic|face)|(?:a\s+)?(?:picture|photo|photograph|image|portrait|pic)\s+of\s+(?:him|her|them)|more|example|examples|another one|continue|why|how|details?)$/i;

const NON_PERSON_TITLE_PATTERN =
  /\b(disambiguation|airport|station|museum|street|road|avenue|boulevard|school|university|college|hospital|award|prize|medal|crater|asteroid|band|album|song|film|movie|novel|book|ship|vessel|bridges?|statue|monument|list of|presidency of|bibliography|discography|filmography|rivalry|career of|family|day|holiday|constitution|election|government|coat of arms|flag of|seal of|emblem|position|office of)\b/i;

const PERSON_BIO_SIGNAL_PATTERN =
  /\b(born\s+\d{4}|born\s+\d{1,2}\s+[A-Z][a-z]+\s+\d{4}|physicist|chemist|biologist|mathematician|scientist|inventor|engineer|astronomer|philosopher|politician|president|prime\s+minister|governor|senator|minister|king|queen|emperor|pharaoh|monarch|leader|activist|writer|author|novelist|poet|playwright|journalist|economist|artist|painter|sculptor|musician|singer|songwriter|rapper|composer|actor|actress|director|footballer|athlete|boxer|player|industrialist|entrepreneur|billionaire|businessman|businesswoman|scholar|professor|doctor|physician|surgeon|astronaut|explorer|general|commander|statesman|philanthropist|theologian|historian|psychologist|sociologist)\b/i;

const NON_PORTRAIT_COMMONS_PATTERN =
  /\b(statue|bust|monument|memorial|plaque|grave|tomb|tombstone|cemetery|headstone|airport|street|road|avenue|boulevard|square|building|house|museum|school|university|college|campus|hospital|bridge|tower|stamp|coin|banknote|currency|medal|award|trophy|thesis|theses|book|cover|notebook|carnet|manuscript|autograph|signature|apparatus|messapparatur|machine|patent|diagram|chart|map|flag|coat of arms|seal|overlay|facebook\s+frame|banner|poster|meeting|summit|conference)\b/i;

function toSmartTitleCase(phrase: string): string {
  const smallWords = new Set(['of', 'the', 'and', 'de', 'da', 'do', 'dos', 'van', 'von', 'der', 'la', 'le', 'el', 'al', 'bin', 'ibn', 'ben']);
  return phrase
    .trim()
    .split(/\s+/)
    .map((word, idx) => {
      if (!word) return word;
      if (/^(jr\.?|sr\.?|ii|iii|iv)$/i.test(word)) {
        return word.length <= 3 && /^i+v?$/i.test(word)
          ? word.toUpperCase()
          : word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
      }
      if (word.includes('-')) {
        return word
          .split('-')
          .map((part) => (part ? part.charAt(0).toUpperCase() + part.slice(1) : part))
          .join('-');
      }
      const lower = word.toLowerCase();
      if (idx > 0 && smallWords.has(lower)) return lower;
      if (/[A-Z]/.test(word.slice(1))) return word;
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(' ');
}

function isWikipediaPersonPage(pg: { title?: string; description?: string; extract?: string }): boolean {
  const title = String(pg?.title || '').trim();
  const desc = String(pg?.description || '').trim();
  const extract = String(pg?.extract || '').trim();
  if (!title) return false;
  if (NON_PERSON_TITLE_PATTERN.test(title) || /\b(disambiguation|airport|station|list of|position|office|award|prize|day)\b/i.test(desc)) {
    return false;
  }
  const combined = `${desc} ${extract}`;
  if (/\((?:born\s+(?:c\.\s*)?\d{3,4}|c\.\s*\d{3,4}|\d{3,4}\s*[–—-]\s*\d{3,4})\)/i.test(combined)) {
    return true;
  }
  if (/\b\d{1,2}\s+[A-Z][a-z]+\s+\d{3,4}\s*[–—-]\s*(?:\d{1,2}\s+[A-Z][a-z]+\s+\d{3,4}|present)?\b/.test(combined)) {
    return true;
  }
  if (PERSON_BIO_SIGNAL_PATTERN.test(desc)) {
    return true;
  }
  if (
    PERSON_BIO_SIGNAL_PATTERN.test(extract.slice(0, 180)) &&
    /\b(?:is|was)\s+(?:an?\s+|the\s+)/i.test(extract.slice(0, 180))
  ) {
    return true;
  }
  return false;
}

function isLikelyGenericHeading(phrase: string): boolean {
  return /^(overview|introduction|summary|conclusion|step\s*\d+|key\s+(?:points|takeaways|facts|contributions)|how\s+it\s+works|example|definition|note|tip|warning|answer|final answer|direct answer|early life|biography|legacy|background|education|career|achievements|light reactions?|dark reactions?|current president|president of|light bulb|theory of relativity)$/i.test(
    phrase.trim()
  );
}

function sanitizeExtractedPersonName(rawName: string): string {
  return rawName
    .replace(/^(?:Sir|Dr\.?|Prof\.?|Professor|Chief|Engr\.?|Barr\.?|Hon\.?|His Excellency|Her Excellency|Rev\.?|Pastor|Imam|Alhaji|Otunba|Asiwaju|Mr\.?|Mrs\.?|Ms\.?)\s+/i, '')
    .replace(/['’]s$/i, '')
    .replace(/[.,:;!?]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function looksLikeProperPersonName(candidate: string): boolean {
  const clean = candidate.trim();
  if (!clean || clean.length < 3 || clean.length > 52) return false;
  if (isLikelyGenericHeading(clean)) return false;
  if (NON_PERSON_TITLE_PATTERN.test(clean) || ROLE_PHRASE_PATTERN.test(clean)) return false;
  if (BIOLOGY_OR_ANATOMY_PATTERN.test(clean) || /\b(diagram|equation|formula|law|theorem|theory|process|cycle|bulb|telephone|computer|internet|nigeria|africa|world)\b/i.test(clean)) {
    return false;
  }
  const words = clean.split(/\s+/);
  if (words.length < 1 || words.length > 5) return false;
  const capWords = words.filter((w) => /^[A-Z]/.test(w));
  return capWords.length >= Math.min(2, words.length);
}

function stripFlagAndEmojiNoise(str: string): string {
  return str
    .replace(/[\u{1F1E6}-\u{1F1FF}]/gu, '')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractRoleHintFromText(text: string): string {
  const snippet = (text || '').slice(0, 420);
  const roleWords =
    snippet.match(
      /\b(nigerian|ghanaian|american|british|canadian|south african|french|german|indian|jamaican|korean|japanese|afrobeats|afrorave|pop|hip[- ]?hop|r&b|musician|singer|songwriter|rapper|producer|artist|actor|actress|footballer|athlete|sprinter|boxer|basketball|physicist|chemist|biologist|scientist|inventor|entrepreneur|billionaire|author|writer|novelist|president|politician|governor)\b/gi
    ) || [];
  return Array.from(new Set(roleWords.map((w) => w.toLowerCase()))).slice(0, 4).join(' ');
}

interface ExtractedPersonDetails {
  name: string;
  altName?: string;
  roleHint?: string;
}

function extractPersonDetailsFromReply(
  assistantReply: string,
  history?: Array<{ role?: string; content?: string }>
): ExtractedPersonDetails | null {
  const tryExtract = (text: string): ExtractedPersonDetails | null => {
    const reply = (text || '').trim();
    if (!reply) return null;

    const roleHint = extractRoleHintFromText(reply);

    // 0. Check explicit "What would you like to know about [Person]?" prompt line
    const promptSubjectMatch = reply.match(/What would you like to know about\s+([^?\n]{2,55})\?/i);
    const explicitPromptSubject = promptSubjectMatch?.[1]
      ? sanitizeExtractedPersonName(stripFlagAndEmojiNoise(promptSubjectMatch[1].replace(/[*_`#]/g, '')))
      : '';

    // 0b. Check stage-name + parenthetical real name (e.g. "Rema (Divine Ikubor) is a Nigerian...")
    const strippedTop = stripFlagAndEmojiNoise(reply.replace(/🎙️\s*\*Heard:\*\s*["“][^"”\n]+["”]/i, ''));
    const stageRealMatch = strippedTop.match(
      /(?:^|\n)(?:#{1,4}\s+)?(?:\*\*)?([A-Z][A-Za-zÀ-ÖØ-öø-ÿ.'’\-]{1,28}(?:\s+[A-Z][A-Za-zÀ-ÖØ-öø-ÿ.'’\-]{1,24})?)(?:\*\*)?\s*\(\s*(?:born\s+)?([A-Z][A-Za-zÀ-ÖØ-öø-ÿ.'’\-]+(?:\s+[A-Z][A-Za-zÀ-ÖØ-öø-ÿ.'’\-]+){1,3})\s*\)\s+(?:is|was|known|rose|became)\b/
    );
    if (stageRealMatch?.[1]) {
      const stage = sanitizeExtractedPersonName(stageRealMatch[1]);
      const real = sanitizeExtractedPersonName(stageRealMatch[2]);
      if (stage && !isLikelyGenericHeading(stage)) {
        return {
          name: explicitPromptSubject || stage,
          altName: real && real.toLowerCase() !== stage.toLowerCase() ? real : undefined,
          roleHint: roleHint || undefined,
        };
      }
    }

    if (explicitPromptSubject && !isLikelyGenericHeading(explicitPromptSubject)) {
      const altMatch = strippedTop.match(/\(\s*(?:born\s+)?([A-Z][A-Za-zÀ-ÖØ-öø-ÿ.'’\-]+(?:\s+[A-Z][A-Za-zÀ-ÖØ-öø-ÿ.'’\-]+){1,3})\s*\)/);
      return {
        name: explicitPromptSubject,
        altName: altMatch?.[1] ? sanitizeExtractedPersonName(altMatch[1]) : undefined,
        roleHint: roleHint || undefined,
      };
    }

    // 1. Markdown headings (# Name)
    const headingMatches = reply.match(/^#{1,4}\s+([^\n]{3,70})$/gim) || [];
    for (const h of headingMatches) {
      const clean = sanitizeExtractedPersonName(stripFlagAndEmojiNoise(h.replace(/^#{1,4}\s+/, '').replace(/[*_`]/g, '')));
      if (looksLikeProperPersonName(clean) && (clean.split(/\s+/).length >= 2 || Boolean(roleHint))) {
        return { name: clean, roleHint: roleHint || undefined };
      }
    }

    // 2. Bold names (**Bola Ahmed Tinubu**, **Thomas Edison**, **Rema**) in leading portion of reply
    const boldMatches = reply.slice(0, 700).match(/\*\*([A-Z][A-Za-zÀ-ÖØ-öø-ÿ.'’\-]+(?:\s+(?:de|da|van|von|al-|el-|bin|ibn|[A-Z][A-Za-zÀ-ÖØ-öø-ÿ.'’\-]+)){0,4})\*\*/g) || [];
    for (const b of boldMatches) {
      const clean = sanitizeExtractedPersonName(stripFlagAndEmojiNoise(b.replace(/\*\*/g, '')));
      if (looksLikeProperPersonName(clean) && (clean.split(/\s+/).length >= 2 || Boolean(roleHint))) {
        return { name: clean, roleHint: roleHint || undefined };
      }
    }

    // 3. Plain-text opening sentence ("Thomas Edison is widely credited...", "Isaac Newton (1642-1727) was...")
    const plain = strippedTop
      .replace(/[*_`#]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 500);

    const leadBioMatch = plain.match(
      /^([A-Z][A-Za-zÀ-ÖØ-öø-ÿ.'’\-]+(?:\s+(?:(?:de|da|van|von|al-|el-|bin|ibn)\s+)?[A-Z][A-Za-zÀ-ÖØ-öø-ÿ.'’\-]+){0,4})(?:\s*\([^)]{2,45}\))?\s+(?:is|was|serves|served|invented|discovered|wrote|founded|created|became|won)\b/
    );
    if (leadBioMatch?.[1]) {
      const clean = sanitizeExtractedPersonName(leadBioMatch[1]);
      if (looksLikeProperPersonName(clean) && (clean.split(/\s+/).length >= 2 || PERSON_BIO_SIGNAL_PATTERN.test(plain))) {
        return { name: clean, roleHint: roleHint || undefined };
      }
    }

    const byMatch = plain.match(
      /\b(?:invented by|discovered by|created by|founded by|written by|authored by|developed by|credited to|president(?:\s+of\s+[A-Za-z]+)?\s+is)\s+([A-Z][A-Za-zÀ-ÖØ-öø-ÿ.'’\-]+(?:\s+(?:(?:de|da|van|von|al-|el-|bin|ibn)\s+)?[A-Z][A-Za-zÀ-ÖØ-öø-ÿ.'’\-]+){1,3})\b/
    );
    if (byMatch?.[1]) {
      const clean = sanitizeExtractedPersonName(byMatch[1]);
      if (looksLikeProperPersonName(clean)) {
        return { name: clean, roleHint: roleHint || undefined };
      }
    }

    return null;
  };

  const direct = tryExtract(assistantReply);
  if (direct) return direct;

  if (Array.isArray(history) && history.length > 0) {
    for (let i = history.length - 1; i >= 0; i--) {
      const h = history[i];
      if (!h?.content) continue;
      const fromHist = tryExtract(h.content);
      if (fromHist) return fromHist;
    }
  }
  return null;
}

function extractPersonFromReply(
  assistantReply: string,
  history?: Array<{ role?: string; content?: string }>
): string {
  return extractPersonDetailsFromReply(assistantReply, history)?.name || '';
}

function cleanVisualTopicPhrase(rawInput: string): string {
  let cleaned = (rawInput || '').trim();
  if (!cleaned) return '';

  cleaned = cleaned
    .replace(/^(please|hey|hi|hello|tutor|ai)\b[,!\s]*/i, '')
    .replace(
      /^(can you\s+|could you\s+|would you\s+|will you\s+|help me\s+(?:understand\s+)?|show me\s+|send me\s+|give me\s+|display\s+|find\s+|draw\s+|generate\s+|create\s+|search\s+(?:the\s+web\s+)?(?:for\s+)?)+/i,
      ''
    )
    .replace(
      /^(?:an?\s+|the\s+)?(?:real\s+|authentic\s+|clear\s+)?(?:images?|pictures?|photos?|photographs?|portraits?|headshots?|diagrams?|illustrations?|pics?|videos?|visuals?|biography|bio|life)\s+(?:of\s+|for\s+|showing\s+|explaining\s+)?/i,
      ''
    )
    .replace(
      /^(?:explain\s+(?:how|what|why|when|where|which|who|the)?|tell me\s+(?:more\s+)?about|describe\s+(?:how|what|the)?|define|what\s+(?:is|are|was|were|does|did|causes|makes)\s+|how\s+(?:does|do|did|is|are|can|to)\s+|why\s+(?:does|do|is|are)\s+|who\s+(?:was|is|were|are|be|invented|discovered|created|founded|wrote|authored|painted|composed|built|designed|developed|formulated|proposed|won)\s+|where\s+(?:is|are)\s+)/i,
      ''
    )
    .replace(/^(?:an?\s+|the\s+)/i, '')
    .replace(
      /\b(?:work|works|working|happen|happens|happening|form|forms|forming|occur|occurs|occurring|erupt|erupts|erupting|function|functions|look like|looks like|mean|means|in detail|clearly|briefly|simply|step by step|for kids|for beginners|for students|with diagrams?|with pictures?|with images?|to explain better|just search the web|abeg|please)\b/gi,
      ' '
    )
    .replace(/\s+/g, ' ')
    .replace(/^[,\-–—:;\s]+|[?!.,\-–—:;\s]+$/g, '')
    .trim();

  if (cleaned.length > 80) {
    cleaned = cleaned.slice(0, 80).replace(/\s+\S*$/, '').trim();
  }
  return cleaned;
}

function deriveDeterministicVisualQueries(
  userPrompt: string,
  assistantReply = '',
  subject = '',
  history?: Array<{ role?: string; content?: string }>
): Array<{
  searchQuery: string;
  altSearchQuery?: string;
  roleHint?: string;
  kind: 'person' | 'animal' | 'anatomy' | 'science' | 'nature' | 'general';
  caption: string;
  wantDiagram?: boolean;
}> {
  const raw = (userPrompt || '').trim();
  if (!shouldFetchChatVisuals(raw, assistantReply, subject, history)) {
    return [];
  }
  if (raw && (TRIVIAL_CHAT_PATTERN.test(raw) || NON_VISUAL_TASK_PATTERN.test(raw))) {
    return [];
  }
  if (raw && PURE_CODE_ONLY_PATTERN.test(raw) && !EXPLICIT_VISUAL_REQUEST_PATTERN.test(raw)) {
    return [];
  }

  // 1. Handle comparisons cleanly (e.g. "compare arteries and veins", "mitosis vs meiosis")
  const compareMatch =
    raw.match(
      /(?:compare|differences?\s+between|contrast)\s+([a-z0-9\s'-]{2,45}?)\s+(?:and|vs\.?|versus|with|to)\s+([a-z0-9\s'-]{2,45})/i
    ) || raw.match(/([a-z0-9\s'-]{2,38}?)\s+(?:vs\.?|versus)\s+([a-z0-9\s'-]{2,38})/i);

  if (compareMatch) {
    const cleanSide = (s: string) =>
      s
        .replace(/^(?:a|an|the)\s+/i, '')
        .replace(/\b(with|pictures?|diagrams?|images?|photos?|in detail|clearly|please|explain)\b/gi, '')
        .replace(/[?!.]+$/g, '')
        .trim();
    const termA = cleanSide(compareMatch[1]);
    const termB = cleanSide(compareMatch[2]);
    if (termA.length >= 2 && termB.length >= 2) {
      const isBio = BIOLOGY_OR_ANATOMY_PATTERN.test(`${termA} ${termB} ${raw}`);
      const kind: 'anatomy' | 'science' = isBio ? 'anatomy' : 'science';
      const enrichQuery = (term: string) => {
        const t = term.trim();
        if (!isBio) return `${t} diagram`;
        if (/\b(artery|arteries|vein|veins|capillary|capillaries)\b/i.test(t) && !/\b(leaf|plant|wing|insect)\b/i.test(t)) {
          return /\bhuman\b/i.test(t) ? `${t} blood vessel anatomy diagram` : `human ${t} blood vessel anatomy diagram`;
        }
        if (/\b(heart|lung|lungs|kidney|nephron|liver|stomach|brain|skin|bone|muscle|neuron)\b/i.test(t) && !/\bhuman\b/i.test(t)) {
          return `human ${t} anatomy diagram`;
        }
        return `${t} diagram`;
      };
      return [
        {
          searchQuery: enrichQuery(termA),
          kind,
          caption: `Visual diagram of ${termA}`,
          wantDiagram: true,
        },
        {
          searchQuery: enrichQuery(termB),
          kind,
          caption: `Visual diagram of ${termB}`,
          wantDiagram: true,
        },
      ];
    }
  }

  // 2. Clean core topic from prompt, falling back to assistant reply / history for vague follow-ups
  let cleaned = cleanVisualTopicPhrase(raw);
  const isVagueFollowup =
    !cleaned ||
    cleaned.length < 2 ||
    VAGUE_VISUAL_FOLLOWUP_PATTERN.test(cleaned);

  const personDetails = extractPersonDetailsFromReply(assistantReply, isVagueFollowup ? history : undefined);
  const personFromReply = personDetails?.name || '';
  const isWhoQuestion = WHO_PERSON_QUESTION_PATTERN.test(raw);
  const isRoleLookup = ROLE_PHRASE_PATTERN.test(cleaned) || ROLE_PHRASE_PATTERN.test(raw);
  const explicitPersonVisual =
    /\b(?:portrait|headshot|biography|bio)\s+(?:of|for)\b|\b(?:what\s+(?:does|did)|how\s+(?:does|did))\s+.{2,50}\s+look\s+like\b/i.test(
      raw
    );
  const hasPossessiveConcept = /['’]s\s+(?:law|laws|theorem|theory|principle|equation|formula|constant|effect|paradox|experiment|model|number|cycle|rule)\b/i.test(
    raw
  );

  // 2a. Pronoun follow-up ("show me his picture", "what does she look like?")
  if (isVagueFollowup) {
    if (
      personFromReply &&
      (/\b(?:he|she|him|her|his|hers|this person|that person|the person)\b/i.test(cleaned) ||
        /\b(?:he|she|him|her|his|hers|this person|that person)\b/i.test(raw) ||
        WHO_PERSON_QUESTION_PATTERN.test(raw))
    ) {
      return [
        {
          searchQuery: personFromReply,
          altSearchQuery: personDetails?.altName,
          roleHint: personDetails?.roleHint,
          kind: 'person',
          caption: `Portrait of ${personFromReply}`,
          wantDiagram: false,
        },
      ];
    }
    const fromReply = cleanVisualTopicPhrase(extractTopicFromReply(assistantReply));
    if (fromReply && fromReply.length >= 2) {
      cleaned = fromReply;
    }
  }

  // 2b. "Who is/was/invented/discovered..." or "current president of..." -> resolve actual Person Name
  if (isWhoQuestion || explicitPersonVisual || (isRoleLookup && /\b(?:picture|photo|image|portrait|show|who)\b/i.test(raw))) {
    let resolvedPerson = '';
    if (isRoleLookup || /\b(?:invented|discovered|created|founded|wrote|authored|painted|composed|built|designed|developed|won)\b/i.test(raw)) {
      resolvedPerson = personFromReply;
    } else {
      // Strip trailing clause like "and explain his laws" or "known for"
      const promptPersonCandidate = sanitizeExtractedPersonName(
        cleaned.split(/\s+(?:and\s+explain|and\s+his|and\s+her|and\s+the|known\s+for|who\s+|whose\s+|about\s+)/i)[0] || ''
      );
      if (
        personFromReply &&
        promptPersonCandidate &&
        promptPersonCandidate.toLowerCase().includes(personFromReply.split(/\s+/).slice(-1)[0].toLowerCase())
      ) {
        resolvedPerson = promptPersonCandidate.split(/\s+/).length <= 4 ? promptPersonCandidate : personFromReply;
      } else {
        resolvedPerson =
          (promptPersonCandidate && !ROLE_PHRASE_PATTERN.test(promptPersonCandidate) ? promptPersonCandidate : '') ||
          personFromReply;
      }
    }

    if (resolvedPerson && resolvedPerson.length >= 2) {
      return [
        {
          searchQuery: resolvedPerson,
          altSearchQuery: personDetails?.altName,
          roleHint: personDetails?.roleHint,
          kind: 'person',
          caption: `Portrait of ${resolvedPerson}`,
          wantDiagram: false,
        },
      ];
    }
  }

  // 2c. Direct Person bio queries (including single-word stage names like "Rema" when reply shows biography / "What would you like to know about ...")
  if (!hasPossessiveConcept && personFromReply) {
    const personLastName = personFromReply.split(/\s+/).slice(-1)[0]?.toLowerCase() || '';
    const rawLower = raw.toLowerCase();
    const cleanedLower = cleaned.toLowerCase();
    const replyExplicitlyPerson = /What would you like to know about\s+/i.test(assistantReply);
    if (
      personLastName.length >= 3 &&
      (replyExplicitlyPerson ||
        cleanedLower === personFromReply.toLowerCase() ||
        cleanedLower.startsWith(`${personFromReply.toLowerCase()} `) ||
        rawLower.startsWith(`${personFromReply.toLowerCase()} `) ||
        (/\b(?:picture|photo|photograph|image|portrait|look like)\b/i.test(raw) && rawLower.includes(personLastName)))
    ) {
      return [
        {
          searchQuery: personFromReply,
          altSearchQuery: personDetails?.altName,
          roleHint: personDetails?.roleHint,
          kind: 'person',
          caption: `Portrait of ${personFromReply}`,
          wantDiagram: false,
        },
      ];
    }
  }

  if (!cleaned || cleaned.length < 2) return [];

  cleaned = cleaned.replace(/\bblack\s+holes\b/gi, 'black hole');

  const combinedCtx = `${raw} ${cleaned} ${subject}`.toLowerCase();
  let kind: 'person' | 'animal' | 'anatomy' | 'science' | 'nature' | 'general' = 'general';

  if (BIOLOGY_OR_ANATOMY_PATTERN.test(combinedCtx)) {
    kind = 'anatomy';
  } else if (
    /\b(eel|lion|cheetah|tiger|shark|whale|eagle|elephant|snake|frog|bird|fish|insect|spider|animal|animals|dog|cat|wolf|bear|octopus|jellyfish|mammal|reptile|amphibian|penguin|dolphin|giraffe|zebra|leopard|gorilla|chimpanzee)\b/.test(
      combinedCtx
    )
  ) {
    kind = 'animal';
  } else if (
    /\b(plant|tree|flower|leaf|forest|coral|mushroom|fungi|chloroplast|ecosystem|volcano|volcanoes|earthquake|tectonic|glacier|tsunami|hurricane|rainbow|river|mountain)\b/.test(
      combinedCtx
    )
  ) {
    kind = 'nature';
  } else if (
    ASTRONOMY_PATTERN.test(combinedCtx) ||
    /\b(physics|chemistry|chemical|atom|atoms|molecule|molecules|electron|proton|neutron|newton|gravity|relativity|quantum|circuit|electricity|magnet|magnetism|wave|waves|optics|prism|thermodynamic|entropy|catalyst|periodic table|acid|base|bond|pythagorean|trigonometry|geometry|triangle|parabola|sine|cosine|vector|matrix|engine|turbine|generator|battery|semiconductor|transistor|laser|radar|rocket)\b/.test(
      combinedCtx
    )
  ) {
    kind = 'science';
  }

  // Physical organs & anatomy benefit from BOTH real/specimen reference AND labelled diagram
  if (
    kind === 'anatomy' &&
    /\b(heart|lung|lungs|brain|kidney|nephron|stomach|liver|digestive|eye|ear|skin|bone|muscle|neuron|skeleton|skull|spine)\b/i.test(
      combinedCtx
    )
  ) {
    return [
      {
        searchQuery: cleaned,
        kind: 'anatomy',
        caption: `Visual reference for ${cleaned}`,
        wantDiagram: false,
      },
      {
        searchQuery: /diagram|anatomy/i.test(cleaned) ? cleaned : `${cleaned} diagram`,
        kind: 'anatomy',
        caption: `Labelled diagram explaining ${cleaned}`,
        wantDiagram: true,
      },
    ];
  }

  // For physics/chemistry/biology/earth concepts where diagrams clarify mechanism cleanly
  const prefersDiagram =
    kind === 'anatomy' ||
    /\b(law|laws|theorem|cycle|circuit|structure|layer|layers|wave|refraction|reflection|fission|fusion|bond|bonds|mitosis|meiosis|osmosis|diffusion|photosynthesis|tectonic|eruption|greenhouse|engine|turbine)\b/i.test(
      combinedCtx
    );

  if (prefersDiagram && kind !== 'animal') {
    return [
      {
        searchQuery: /diagram|structure/i.test(cleaned) ? cleaned : `${cleaned} diagram`,
        kind: kind === 'general' ? 'science' : kind,
        caption: `Explanatory diagram of ${cleaned}`,
        wantDiagram: true,
      },
    ];
  }

  const isExplicitVisual = EXPLICIT_VISUAL_REQUEST_PATTERN.test(raw);
  if (
    kind === 'general' &&
    !isExplicitVisual &&
    /\b(meaning|define|definition|how to|why|advice|tips|essay|poem|story|joke|grammar|tense|translate|economics|inflation|democracy|philosophy|justice|freedom|religion|exam|jamb|waec|study|calculate|solve|equation|code|program|software)\b/i.test(
      combinedCtx
    )
  ) {
    return [];
  }

  return [
    {
      searchQuery: cleaned,
      kind,
      caption: `Visual reference for ${cleaned}`,
      wantDiagram: false,
    },
  ];
}

export interface ScientificImageCandidate {
  url: string;
  fileName: string;
  title: string;
  description: string;
  wikiDescription?: string;
  sourceName: string;
  sourceUrl?: string;
  mime?: string;
  mediaType: VisualMediaAuthenticityType;
  score: number;
}

export async function gatherScientificImageCandidates(
  searchQuery: string,
  kind: 'person' | 'animal' | 'anatomy' | 'science' | 'nature' | 'general',
  options?: { preferDiagram?: boolean; preferPhoto?: boolean; altSearchQuery?: string; roleHint?: string }
): Promise<ScientificImageCandidate[]> {
  const cleanQ = searchQuery.trim();
  if (!cleanQ) return [];

  const isPersonKind = kind === 'person';
  const altQ = (options?.altSearchQuery || '').trim();
  const roleHint = (options?.roleHint || '').trim();
  const allowDiagrams =
    !isPersonKind && (kind === 'anatomy' || kind === 'science' || kind === 'general' || kind === 'nature');
  const isAstro = !isPersonKind && ASTRONOMY_PATTERN.test(cleanQ);
  const isMedicalOrBio = !isPersonKind && (kind === 'anatomy' || BIOLOGY_OR_ANATOMY_PATTERN.test(cleanQ));
  const coreTerm = isPersonKind
    ? cleanQ
    : cleanQ.replace(/\b(anatomy|labelled|labeled|diagram|illustration|microscope|real|specimen)\b/gi, '').trim() || cleanQ;

  const ANATOMY_STOP_WORDS = new Set([
    'human', 'body', 'organ', 'system', 'structure', 'anatomy', 'physiology',
    'diagram', 'labelled', 'labeled', 'illustration', 'picture', 'photo',
    'image', 'microscope', 'microscopic', 'real', 'specimen', 'compare', 'versus',
    'internal', 'external', 'process', 'cycle', 'effect', 'theory', 'law', 'laws',
  ]);

  const rawTokens = `${coreTerm} ${altQ}`
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 2);
  const keyTokens = isPersonKind ? rawTokens : rawTokens.filter((w) => !ANATOMY_STOP_WORDS.has(w) && w.length >= 3);
  const activeTokens = keyTokens.length > 0 ? keyTokens : rawTokens;
  const commonsCleanQ = cleanQ.replace(/['’]/g, '');
  const roleHintTokens = roleHint
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3);

  const STEM_SYNONYMS: Record<string, string[]> = {
    heart: ['cardiac', 'coronary', 'ventricle', 'atrium', 'myocard', 'aorta'],
    kidney: ['renal', 'nephron', 'glomerul'],
    nephron: ['kidney', 'renal', 'glomerul', 'tubule', 'bowman'],
    lung: ['pulmonary', 'alveol', 'bronch', 'respirat', 'trachea', 'pleura'],
    lungs: ['pulmonary', 'alveol', 'bronch', 'respirat', 'trachea'],
    brain: ['cerebr', 'cerebell', 'encephal', 'cortex', 'medulla'],
    liver: ['hepat', 'biliary'],
    stomach: ['gastric', 'pylor', 'fundus'],
    bone: ['oste', 'femur', 'skelet', 'trabecul', 'marrow', 'perioste'],
    femur: ['femoral', 'thigh', 'bone'],
    muscle: ['myofibril', 'sarcomere', 'actin', 'myosin', 'striated', 'biceps'],
    artery: ['arterial', 'aorta', 'tunica'],
    arteries: ['arterial', 'artery', 'aorta'],
    vein: ['venous', 'vena'],
    veins: ['venous', 'vein', 'vena'],
    neuron: ['axon', 'dendrite', 'synapse', 'myelin', 'soma'],
    skin: ['epidermis', 'dermis', 'integument', 'melanocyte'],
    earth: ['crust', 'mantle', 'core', 'geolog', 'lithosphere'],
    volcano: ['magma', 'lava', 'caldera', 'eruption'],
    volcanoes: ['volcano', 'magma', 'lava', 'eruption'],
    newton: ['inertia', 'acceleration', 'momentum', 'action', 'reaction', 'force'],
  };

  const expandedStems = new Set<string>(activeTokens);
  if (!isPersonKind) {
    for (const tok of activeTokens) {
      if (tok.endsWith('s') && tok.length > 4) expandedStems.add(tok.slice(0, -1));
      const syns = STEM_SYNONYMS[tok];
      if (syns) syns.forEach((s) => expandedStems.add(s));
    }
  }

  const openStaxQuery = isMedicalOrBio
    ? options?.preferDiagram
      ? `${coreTerm} (OpenStax OR Blausen)`
      : `${coreTerm} OpenStax`
    : '';

  const wikiExactBase =
    isMedicalOrBio
      ? coreTerm
          .replace(/\b(human|blood vessel|vascular)\b/gi, '')
          .replace(/\s+/g, ' ')
          .trim() || coreTerm
      : coreTerm;

  const personTitleExtras: string[] = [];
  if (isPersonKind) {
    if (altQ) {
      personTitleExtras.push(altQ, toSmartTitleCase(altQ));
    }
    if (coreTerm.split(/\s+/).length === 1) {
      if (/\b(singer|musician|afrobeats|rapper|songwriter)\b/i.test(roleHint)) {
        personTitleExtras.push(`${toSmartTitleCase(coreTerm)} (musician)`, `${toSmartTitleCase(coreTerm)} (singer)`, `${toSmartTitleCase(coreTerm)} (rapper)`);
      } else if (/\b(actor|actress)\b/i.test(roleHint)) {
        personTitleExtras.push(`${toSmartTitleCase(coreTerm)} (actor)`);
      } else if (/\b(footballer|athlete|player)\b/i.test(roleHint)) {
        personTitleExtras.push(`${toSmartTitleCase(coreTerm)} (footballer)`);
      }
    }
  }

  const wikiTitleVariants = Array.from(new Set([wikiExactBase, toSmartTitleCase(wikiExactBase), ...personTitleExtras])).join('|');
  const wikiSearchTerm = isPersonKind
    ? [coreTerm, altQ, roleHintTokens.slice(0, 2).join(' ')].filter(Boolean).join(' ')
    : coreTerm;
  const commonsPersonQuery = altQ
    ? `"${altQ}" OR (${commonsCleanQ} ${roleHintTokens[0] || 'portrait'})`
    : `${commonsCleanQ} ${roleHintTokens[0] || 'portrait'}`;

  const [
    wikiExactData,
    wikiSearchData,
    commonsData,
    commonsOpenStaxData,
    openiData,
    wellcomeData,
    openverseData,
    inatData,
    nasaData,
  ] = await Promise.all([
    fetchJsonSafe(
      `https://en.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(
        wikiTitleVariants
      )}&redirects=1&prop=pageimages|info|extracts|description|pageprops&exintro=1&explaintext=1&exchars=260&piprop=thumbnail&pithumbsize=900&inprop=url&format=json&origin=*`,
      2100
    ),
    fetchJsonSafe(
      `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
        wikiSearchTerm
      )}&gsrlimit=6&prop=pageimages|info|extracts|description|pageprops&exintro=1&explaintext=1&exchars=260&piprop=thumbnail&pithumbsize=900&inprop=url&format=json&origin=*`,
      2100
    ),
    fetchJsonSafe(
      `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(
        isPersonKind ? commonsPersonQuery : commonsCleanQ
      )}&gsrlimit=8&prop=imageinfo&iiprop=url|mime|size|extmetadata&iiurlwidth=900&format=json&origin=*`,
      1900
    ),
    openStaxQuery
      ? fetchJsonSafe(
          `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(
            openStaxQuery
          )}&gsrlimit=6&prop=imageinfo&iiprop=url|mime|size|extmetadata&iiurlwidth=900&format=json&origin=*`,
          1800
        )
      : Promise.resolve(null),
    isMedicalOrBio
      ? fetchJsonSafe(
          `https://openi.nlm.nih.gov/api/search?query=${encodeURIComponent(coreTerm)}&m=1&n=6`,
          1700
        )
      : Promise.resolve(null),
    isMedicalOrBio
      ? fetchJsonSafe(
          `https://api.wellcomecollection.org/catalogue/v2/works?query=${encodeURIComponent(
            coreTerm
          )}&workType=q&pageSize=5`,
          1700
        )
      : Promise.resolve(null),
    isPersonKind
      ? Promise.resolve(null)
      : fetchJsonSafe(
          `https://api.openverse.org/v1/images/?q=${encodeURIComponent(coreTerm)}&page_size=6`,
          1500
        ),
    kind === 'animal' || kind === 'nature'
      ? fetchJsonSafe(
          `https://api.inaturalist.org/v1/taxa?q=${encodeURIComponent(cleanQ)}&per_page=4&is_active=true`,
          1500
        )
      : Promise.resolve(null),
    isAstro
      ? fetchJsonSafe(
          `https://images-api.nasa.gov/search?q=${encodeURIComponent(cleanQ)}&media_type=image`,
          1500
        )
      : Promise.resolve(null),
  ]);

  const exactPagesRaw = (wikiExactData?.query?.pages ? Object.values(wikiExactData.query.pages) : []) as any[];
  const wikiSearchPagesSorted = (
    wikiSearchData?.query?.pages ? Object.values(wikiSearchData.query.pages) : []
  ) as any[];
  wikiSearchPagesSorted.sort((a, b) => Number(a?.index ?? 99) - Number(b?.index ?? 99));

  const queryMatchesTitle = (title: string): boolean => {
    const tLow = title.toLowerCase();
    return activeTokens.some((tok) => tLow.includes(tok));
  };

  const detectedPersonMode =
    isPersonKind ||
    exactPagesRaw.some((pg) => pg?.missing === undefined && isWikipediaPersonPage(pg)) ||
    (kind === 'general' &&
      wikiSearchPagesSorted.slice(0, 1).some((pg) => isWikipediaPersonPage(pg) && queryMatchesTitle(String(pg?.title || ''))));

  // Wikidata P18 fallback if Wikipedia person page has no thumbnail
  const fallbackWikiQid = (() => {
    if (!detectedPersonMode) return '';
    const validExactWithThumb = exactPagesRaw.find((pg) => pg?.missing === undefined && pg?.thumbnail?.source && isWikipediaPersonPage(pg));
    if (validExactWithThumb) return '';
    const validSearchWithThumb = wikiSearchPagesSorted
      .slice(0, 2)
      .find((pg) => pg?.thumbnail?.source && isWikipediaPersonPage(pg) && queryMatchesTitle(String(pg?.title || '')));
    if (validSearchWithThumb) return '';
    const candidatePg =
      exactPagesRaw.find((pg) => pg?.missing === undefined && isWikipediaPersonPage(pg) && pg?.pageprops?.wikibase_item) ||
      wikiSearchPagesSorted.find((pg) => isWikipediaPersonPage(pg) && pg?.pageprops?.wikibase_item);
    return String(candidatePg?.pageprops?.wikibase_item || '');
  })();

  let wikidataPortraitCand: Omit<ScientificImageCandidate, 'mediaType'> | null = null;
  if (fallbackWikiQid) {
    const wd = await fetchJsonSafe(
      `https://www.wikidata.org/w/api.php?action=wbgetclaims&entity=${encodeURIComponent(fallbackWikiQid)}&property=P18&format=json&origin=*`,
      1500
    );
    const p18File = wd?.claims?.P18?.[0]?.mainsnak?.datavalue?.value;
    if (typeof p18File === 'string' && p18File.trim()) {
      const ci = await fetchJsonSafe(
        `https://commons.wikimedia.org/w/api.php?action=query&titles=${encodeURIComponent(
          `File:${p18File.trim()}`
        )}&prop=imageinfo&iiprop=url|mime|size&iiurlwidth=900&format=json&origin=*`,
        1500
      );
      const ciPage = Object.values((ci?.query?.pages || {}) as Record<string, any>)[0] as any;
      const ciInfo = Array.isArray(ciPage?.imageinfo) ? ciPage.imageinfo[0] : null;
      const wdUrl = ciInfo?.thumburl || ciInfo?.url;
      if (wdUrl) {
        wikidataPortraitCand = {
          url: String(wdUrl),
          fileName: p18File.trim(),
          title: toSmartTitleCase(coreTerm),
          description: `Verified portrait of ${toSmartTitleCase(coreTerm)}`,
          sourceName: 'Wikipedia · Wikidata',
          sourceUrl: `https://www.wikidata.org/wiki/${fallbackWikiQid}`,
          mime: String(ciInfo?.mime || ''),
          score: 1410,
        };
      }
    }
  }

  const candidates: Array<ScientificImageCandidate & { _matchedTokens: number }> = [];
  const candidateByUrl = new Map<string, ScientificImageCandidate & { _matchedTokens: number }>();
  const seenFileStems = new Set<string>();
  const queryHasAndOrWith = /\b(and|with)\b/i.test(cleanQ);

  const pushCand = (
    cand: Omit<ScientificImageCandidate, 'mediaType'> & { mediaType?: VisualMediaAuthenticityType }
  ) => {
    const cleanUrl = normalizeMediaCdnUrl(cand.url);
    if (!cleanUrl || !/^https:\/\//i.test(cleanUrl)) return;
    if (BAD_CHAT_IMAGE_PATTERN.test(`${cand.title} ${cand.fileName} ${cand.description} ${cleanUrl}`)) return;

    const rawFileKey = cand.fileName
      .replace(/^File:/i, '')
      .replace(/\.(svg|png|jpe?g|webp|gif)+$/i, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '');

    const mediaType =
      cand.mediaType ||
      classifyScientificMediaType({
        mime: cand.mime,
        title: cand.title,
        fileName: cand.fileName,
        description: cand.description,
        sourceName: cand.sourceName,
        url: cleanUrl,
      });

    const titleAndFile = `${cand.title} ${cand.fileName}`.toLowerCase();
    const fullMeta = `${titleAndFile} ${cand.description}`.toLowerCase();
    let titleMatches = 0;
    let bodyMatches = 0;
    for (const stem of expandedStems) {
      if (titleAndFile.includes(stem)) titleMatches++;
      else if (fullMeta.includes(stem)) bodyMatches++;
    }
    const totalMatches = titleMatches + bodyMatches;

    let adjustedScore = cand.score;
    if (titleMatches > 0) adjustedScore += 150 + titleMatches * 45;
    else if (bodyMatches > 0) adjustedScore += 40;
    else if (activeTokens.length > 0 && !cand.sourceName.startsWith('Wikipedia')) adjustedScore -= 550;

    if (detectedPersonMode) {
      const isAuthoritativeWiki = cand.sourceName.startsWith('Wikipedia');
      const isSvg = (cand.mime || '').toLowerCase() === 'image/svg+xml' || /\.svg(?:\/|\?|$)/i.test(cleanUrl);
      if (isSvg) adjustedScore -= 900;

      if (roleHintTokens.length > 0) {
        const metaLower = `${cand.title} ${cand.wikiDescription || ''} ${cand.description}`.toLowerCase();
        const roleHits = roleHintTokens.filter((rt) => metaLower.includes(rt)).length;
        if (roleHits > 0) {
          adjustedScore += roleHits * 180;
        } else if (isAuthoritativeWiki) {
          adjustedScore -= 420;
        }
      }

      // Guard mononym person lookups (e.g. "Rema") against other surnames ("Rema Namakula") unless altQ/role confirms match
      if (isAuthoritativeWiki && coreTerm.split(/\s+/).length === 1 && !cand.title.toLowerCase().includes(`(${coreTerm.toLowerCase()})`)) {
        const cleanTitleWords = cand.title.replace(/\([^)]*\)/g, '').trim().split(/\s+/);
        const matchesAlt = altQ && cand.title.toLowerCase().includes(altQ.toLowerCase());
        if (cleanTitleWords.length > 1 && !matchesAlt && altQ) {
          adjustedScore -= 650;
        }
      }

      if (!isAuthoritativeWiki) {
        if (titleMatches === 0) {
          adjustedScore -= 850;
        }
        if (NON_PORTRAIT_COMMONS_PATTERN.test(`${cand.title} ${cand.fileName} ${cand.description}`)) {
          adjustedScore -= 700;
        }
        if (!queryHasAndOrWith && /\b(with|and)\b/i.test(`${cand.title} ${cand.fileName}`)) {
          adjustedScore -= 420;
        }
        if (/\b(portrait|headshot|\(cropped\)|official)\b/i.test(`${cand.title} ${cand.fileName}`)) {
          adjustedScore += 120;
        }
        if (/flickr|openverse/i.test(cand.sourceName)) {
          adjustedScore -= 350;
        }
      }
    }

    if (
      isMedicalOrBio &&
      !/\b(dog|canine|cat|feline|rat|mouse|frog|pig|horse|cow)\b/i.test(cleanQ) &&
      /\b(dog'?s?|canine|feline|equine|bovine|porcine|veterinary|murine)\b/i.test(fullMeta)
    ) {
      adjustedScore -= 240;
    }

    if (
      isMedicalOrBio &&
      !/\b(leaf|leaves|plant|insect|fly|wing|diptera|moth|beetle|botan|xylem|phloem)\b/i.test(cleanQ) &&
      /\b(wing\s+veins?|canacidae|diptera|venation|entomolog|leaf\s+vein|petiole|dicot|monocot|hymenoptera|coleoptera|lepidoptera)\b/i.test(
        fullMeta
      )
    ) {
      adjustedScore -= 700;
    }

    if (
      options?.preferDiagram &&
      (mediaType === 'Anatomical Diagram' || mediaType === 'Medical Illustration' || mediaType === 'Scientific Diagram')
    ) {
      adjustedScore += 110;
    }
    if ((options?.preferPhoto || detectedPersonMode) && (mediaType === 'Real Photograph' || mediaType === 'Microscopic Image')) {
      adjustedScore += 110;
    }

    const existing = candidateByUrl.get(cleanUrl);
    if (existing) {
      if (adjustedScore > existing.score) {
        Object.assign(existing, {
          ...cand,
          url: cleanUrl,
          mediaType,
          score: adjustedScore,
          _matchedTokens: Math.max(existing._matchedTokens, totalMatches),
        });
      }
      return;
    }

    if (rawFileKey.length > 8 && seenFileStems.has(rawFileKey)) return;

    const entry = { ...cand, url: cleanUrl, mediaType, score: adjustedScore, _matchedTokens: totalMatches };
    candidateByUrl.set(cleanUrl, entry);
    if (rawFileKey.length > 8) seenFileStems.add(rawFileKey);
    candidates.push(entry);
  };

  // 1. Authoritative Wikipedia Exact Page (prioritized FIRST so Commons never steals its URL)
  for (const pg of exactPagesRaw) {
    if (pg?.missing !== undefined) continue;
    const thumb = pg?.thumbnail?.source;
    if (!thumb) continue;
    const w = Number(pg?.thumbnail?.width || 0);
    const h = Number(pg?.thumbnail?.height || 0);
    if ((w && w < 180) || (h && h < 140)) continue;
    const title = String(pg?.title || '');
    const fileName = extractFilenameFromUrl(String(thumb));
    const wikiDesc = String(pg?.description || '').trim();
    const extract = String(pg?.extract || '').slice(0, 200);
    const isPersonPg = isWikipediaPersonPage(pg);
    const baseScore =
      detectedPersonMode && !isPersonPg && NON_PERSON_TITLE_PATTERN.test(`${title} ${wikiDesc}`)
        ? 450
        : isPersonPg || detectedPersonMode
        ? 1450
        : 950;

    pushCand({
      url: String(thumb),
      fileName,
      title,
      description: extract || wikiDesc || title,
      ...(wikiDesc ? { wikiDescription: wikiDesc } : {}),
      sourceName: 'Wikipedia',
      sourceUrl: pg?.fullurl ? String(pg.fullurl) : undefined,
      ...(isPersonPg || detectedPersonMode ? { mediaType: 'Real Photograph' as VisualMediaAuthenticityType } : {}),
      score: baseScore,
    });
  }

  // 2. Authoritative Wikipedia Search Results (sorted by Wikipedia relevance index)
  for (let idx = 0; idx < wikiSearchPagesSorted.length; idx++) {
    const pg = wikiSearchPagesSorted[idx];
    const thumb = pg?.thumbnail?.source;
    if (!thumb) continue;
    const w = Number(pg?.thumbnail?.width || 0);
    const h = Number(pg?.thumbnail?.height || 0);
    if ((w && w < 180) || (h && h < 140)) continue;
    const title = String(pg?.title || '');
    const fileName = extractFilenameFromUrl(String(thumb));
    const wikiDesc = String(pg?.description || '').trim();
    const extract = String(pg?.extract || '').slice(0, 200);
    const isPersonPg = isWikipediaPersonPage(pg);
    let baseScore = 820 - idx * 25;
    if (detectedPersonMode) {
      if (isPersonPg && queryMatchesTitle(title)) {
        baseScore = 1350 - idx * 35;
      } else if (!isPersonPg || NON_PERSON_TITLE_PATTERN.test(`${title} ${wikiDesc}`)) {
        baseScore = 380 - idx * 25;
      }
    }
    pushCand({
      url: String(thumb),
      fileName,
      title,
      description: extract || wikiDesc || title,
      ...(wikiDesc ? { wikiDescription: wikiDesc } : {}),
      sourceName: 'Wikipedia',
      sourceUrl: pg?.fullurl ? String(pg.fullurl) : undefined,
      ...(isPersonPg ? { mediaType: 'Real Photograph' as VisualMediaAuthenticityType } : {}),
      score: baseScore,
    });
  }

  if (wikidataPortraitCand) {
    pushCand({
      ...wikidataPortraitCand,
      mediaType: 'Real Photograph',
    });
  }

  if (Array.isArray(inatData?.results)) {
    for (const t of inatData.results) {
      const photo = t?.default_photo?.medium_url || t?.default_photo?.url;
      if (!photo) continue;
      const common = t?.preferred_common_name || t?.name || cleanQ;
      const sci = t?.name || '';
      pushCand({
        url: String(photo),
        fileName: `${common} ${sci}`.trim(),
        title: `${common}${sci && sci !== common ? ` (${sci})` : ''}`,
        description: `Authentic biological taxon photograph (${t?.iconic_taxon_name || 'Nature'})`,
        sourceName: 'iNaturalist',
        sourceUrl: t?.wikipedia_url || (t?.id ? `https://www.inaturalist.org/taxa/${t.id}` : undefined),
        mediaType: 'Real Photograph',
        score: kind === 'animal' ? 940 : 815,
      });
    }
  }

  if (Array.isArray(nasaData?.collection?.items)) {
    for (const item of nasaData.collection.items.slice(0, 5)) {
      const link = Array.isArray(item?.links)
        ? item.links.find((l: any) => l?.href && (l?.render === 'image' || /\.(jpg|jpeg|png)$/i.test(l.href)))
        : null;
      const meta = Array.isArray(item?.data) ? item.data[0] : null;
      if (!link?.href || !meta?.title) continue;
      const nasaId = meta?.nasa_id || '';
      pushCand({
        url: String(link.href),
        fileName: String(meta.title),
        title: String(meta.title),
        description: String(meta.description || meta.title).slice(0, 220),
        sourceName: 'NASA',
        sourceUrl: nasaId ? `https://images.nasa.gov/details/${encodeURIComponent(nasaId)}` : 'https://images.nasa.gov',
        score: 915,
      });
    }
  }

  const consumeCommonsResult = (dataObj: any, bonusScore: number) => {
    const commonsFiles = (dataObj?.query?.pages ? Object.values(dataObj.query.pages) : []) as any[];
    commonsFiles.sort((a, b) => Number(a?.index ?? 99) - Number(b?.index ?? 99));
    for (const file of commonsFiles) {
      const info = Array.isArray(file?.imageinfo) ? file.imageinfo[0] : null;
      if (!info) continue;
      const mime = String(info?.mime || '').toLowerCase();
      const isRaster = mime === 'image/jpeg' || mime === 'image/png' || mime === 'image/webp';
      const isDiagramSvg = allowDiagrams && mime === 'image/svg+xml' && Boolean(info?.thumburl);
      if (!isRaster && !isDiagramSvg) continue;

      const url = info?.thumburl || info?.url;
      if (!url) continue;
      const w = Number(info?.thumbwidth || info?.width || 0);
      const h = Number(info?.thumbheight || info?.height || 0);
      if ((w && w < 220) || (h && h < 160)) continue;

      const title = String(file?.title || '')
        .replace(/^File:/i, '')
        .replace(/\.[a-z0-9]+$/i, '')
        .replace(/_/g, ' ')
        .trim();
      const desc = String(info?.extmetadata?.ImageDescription?.value || '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 220);
      const artist = String(info?.extmetadata?.Artist?.value || info?.extmetadata?.Credit?.value || '')
        .replace(/<[^>]+>/g, ' ')
        .trim();

      if (
        kind === 'animal' &&
        /\b(map|range|distribution|cladogram|phylogeny|apparatus|electrometer|generator|circuit)\b/i.test(
          `${title} ${desc}`
        )
      ) {
        continue;
      }

      const combinedMeta = `${title} ${desc} ${artist}`.toLowerCase();
      let sourceLabel = 'Wikimedia Commons';
      if (/\bopenstax\b/i.test(combinedMeta)) sourceLabel = 'OpenStax · Wikimedia Commons';
      else if (/\bblausen\b/i.test(combinedMeta)) sourceLabel = 'Blausen Medical · Wikimedia Commons';
      else if (/\bnational cancer institute\b|\bnci\b/i.test(combinedMeta)) sourceLabel = 'NCI Visuals · Wikimedia Commons';
      else if (/\bcenters for disease control\b|\bcdc\b/i.test(combinedMeta)) sourceLabel = 'CDC PHIL · Wikimedia Commons';

      pushCand({
        url: String(url),
        fileName: title,
        title,
        description: desc || title,
        sourceName: sourceLabel,
        sourceUrl: info?.descriptionurl ? String(info.descriptionurl) : undefined,
        mime,
        ...(detectedPersonMode ? { mediaType: 'Real Photograph' as VisualMediaAuthenticityType } : {}),
        score: (isDiagramSvg && (kind === 'anatomy' || kind === 'nature' || kind === 'science') ? 875 : 840) + bonusScore,
      });
    }
  };

  consumeCommonsResult(commonsOpenStaxData, 35);
  consumeCommonsResult(commonsData, 0);

  if (Array.isArray(openiData?.list)) {
    for (const item of openiData.list) {
      const relImg = item?.imgLarge || item?.imgThumb;
      if (!relImg) continue;
      const fullImgUrl = String(relImg).startsWith('http')
        ? String(relImg)
        : `https://openi.nlm.nih.gov${String(relImg).startsWith('/') ? '' : '/'}${relImg}`;
      const cap = String(item?.image?.caption || item?.imgType || item?.title || '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 240);
      const title = String(item?.title || coreTerm).replace(/<[^>]+>/g, ' ').trim();
      const pmcUrl = item?.pmc_url
        ? String(item.pmc_url).replace(/^http:\/\//i, 'https://')
        : item?.pmcid
        ? `https://pmc.ncbi.nlm.nih.gov/articles/PMC${item.pmcid}/`
        : 'https://openi.nlm.nih.gov';

      pushCand({
        url: fullImgUrl,
        fileName: `${title} ${cap.slice(0, 60)}`,
        title,
        description: cap || title,
        sourceName: 'NIH Open-i (NLM / PMC)',
        sourceUrl: pmcUrl,
        score: 775,
      });
    }
  }

  if (Array.isArray(wellcomeData?.results)) {
    for (const work of wellcomeData.results) {
      const rawThumb = work?.thumbnail?.url;
      if (!rawThumb) continue;
      const cleanThumb = String(rawThumb).replace(/\/full\/\d+,\//i, '/full/800,/');
      const title = String(work?.title || coreTerm).trim();
      const desc = String(work?.description || title)
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 220);
      pushCand({
        url: cleanThumb,
        fileName: title,
        title,
        description: desc,
        sourceName: 'Wellcome Collection',
        sourceUrl: work?.id ? `https://wellcomecollection.org/works/${work.id}` : 'https://wellcomecollection.org',
        score: 760,
      });
    }
  }

  if (Array.isArray(openverseData?.results)) {
    for (const item of openverseData.results) {
      const url = item?.url || item?.thumbnail;
      if (!url) continue;
      const w = Number(item?.width || 0);
      const h = Number(item?.height || 0);
      if ((w && w < 240) || (h && h < 180)) continue;
      const title = String(item?.title || '').trim();
      const sourceLabel = item?.source ? `Openverse · ${item.source}` : 'Openverse';
      const isFlickr = String(item?.source || '').toLowerCase() === 'flickr';
      pushCand({
        url: String(url),
        fileName: title || extractFilenameFromUrl(String(url)),
        title: title || cleanQ,
        description: title || cleanQ,
        sourceName: sourceLabel,
        sourceUrl: item?.foreign_landing_url ? String(item.foreign_landing_url) : undefined,
        score: isMedicalOrBio && isFlickr ? 690 : 765,
      });
    }
  }

  const relevantOnly = candidates.filter((c) => c._matchedTokens > 0 || c.sourceName.startsWith('Wikipedia'));
  const pool = relevantOnly.length >= 2 ? relevantOnly : candidates;
  return pool
    .sort((a, b) => b.score - a.score)
    .slice(0, 14)
    .map(({ _matchedTokens: _m, ...rest }) => rest);
}

export async function searchEducationalAnatomyVideos(
  topicQuery: string,
  maxVideos = 3
): Promise<ChatExplanationVideo[]> {
  const cleanTopic = topicQuery
    .replace(/\b(human|anatomy|diagram|labelled|labeled|photo|image|picture|show me|how does|how do|work|works|system|body|structure|the|and|for|of)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleanTopic || cleanTopic.length < 3) return [];

  const searchTerms = Array.from(
    new Set([`${cleanTopic} anatomy filetype:video`, `${cleanTopic} filetype:video`])
  );

  const [vidResA, vidResB] = await Promise.all(
    searchTerms.map((q) =>
      fetchJsonSafe(
        `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(
          q
        )}&gsrlimit=5&prop=videoinfo&viprop=url|mime|size|derivatives|extmetadata&format=json&origin=*`,
        2200
      )
    )
  );

  const pagesMap = new Map<string, any>();
  for (const resObj of [vidResA, vidResB]) {
    const pages = Object.values((resObj?.query?.pages || {}) as Record<string, any>);
    for (const p of pages) {
      if (p?.title && !pagesMap.has(p.title)) {
        pagesMap.set(p.title, p);
      }
    }
  }

  const VIDEO_STOP = new Set([
    'human', 'body', 'system', 'organ', 'process', 'structure', 'function',
    'cycle', 'flow', 'cell', 'cells', 'work', 'works', 'biology', 'medical',
    'blood', 'vessel', 'vessels',
  ]);
  const coreTokens = cleanTopic
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3 && !VIDEO_STOP.has(w));
  if (coreTokens.length === 0) return [];

  const videos: Array<ChatExplanationVideo & { _score: number }> = [];
  const mapMime = (rawMime: string, rawUrl: string): 'video/mp4' | 'video/webm' | 'video/quicktime' | null => {
    const m = rawMime.toLowerCase();
    const u = rawUrl.toLowerCase();
    if (!u || /\.(mpd|m3u8)(\?|$)/i.test(u)) return null;
    if (m.includes('mp4') || u.endsWith('.mp4')) return 'video/mp4';
    if (m.includes('webm') || u.endsWith('.webm')) return 'video/webm';
    if (m.includes('quicktime') || u.endsWith('.mov')) return 'video/quicktime';
    return null;
  };

  for (const pg of pagesMap.values()) {
    const vi = Array.isArray(pg?.videoinfo) ? pg.videoinfo[0] : null;
    if (!vi) continue;

    const rawTitle = String(pg.title || '')
      .replace(/^File:/i, '')
      .replace(/\.[a-z0-9]+$/i, '')
      .replace(/_/g, ' ')
      .trim();
    const desc = String(vi?.extmetadata?.ImageDescription?.value || '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const titleLower = rawTitle.toLowerCase();
    const combinedText = `${rawTitle} ${desc}`.toLowerCase();

    const matchedTitleToks = coreTokens.filter((tok) => titleLower.includes(tok));
    const matchedToks = coreTokens.filter((tok) => combinedText.includes(tok));
    const minNeeded = coreTokens.length >= 2 ? Math.min(2, coreTokens.length) : 1;
    if (matchedToks.length < minNeeded || matchedTitleToks.length === 0) {
      continue;
    }

    const rawSources: Array<{ url: string; mime: string; width?: number; height?: number; isTranscode?: boolean }> = [];
    const seen = new Set<string>();

    for (const d of Array.isArray(vi.derivatives) ? vi.derivatives : []) {
      const srcUrl = normalizeMediaCdnUrl(d?.src || '');
      const mapped = mapMime(String(d?.type || ''), srcUrl);
      if (!mapped || seen.has(srcUrl)) continue;
      seen.add(srcUrl);
      rawSources.push({
        url: srcUrl,
        mime: mapped,
        width: d?.width ? Number(d.width) : undefined,
        height: d?.height ? Number(d.height) : undefined,
        isTranscode: true,
      });
    }

    const mainUrl = normalizeMediaCdnUrl(vi?.url || '');
    const mainMapped = mapMime(String(vi?.mime || ''), mainUrl);
    if (mainMapped && !seen.has(mainUrl)) {
      seen.add(mainUrl);
      rawSources.push({
        url: mainUrl,
        mime: mainMapped,
        width: vi?.width ? Number(vi.width) : undefined,
        height: vi?.height ? Number(vi.height) : undefined,
        isTranscode: false,
      });
    }

    if (rawSources.length === 0) continue;

    rawSources.sort((a, b) => {
      const aTrans = a.isTranscode ? 2000 : 0;
      const bTrans = b.isTranscode ? 2000 : 0;
      const aMime = a.mime === 'video/mp4' ? 900 : a.mime === 'video/webm' ? 600 : 100;
      const bMime = b.mime === 'video/mp4' ? 900 : b.mime === 'video/webm' ? 600 : 100;
      const aRes = !a.height ? 80 : a.height >= 360 && a.height <= 720 ? 250 + a.height * 0.2 : 120;
      const bRes = !b.height ? 80 : b.height >= 360 && b.height <= 720 ? 250 + b.height * 0.2 : 120;
      return bTrans + bMime + bRes - (aTrans + aMime + aRes);
    });

    const finalSources = rawSources.map(({ isTranscode: _t, ...rest }) => rest).slice(0, 3);
    const isMedicalAnimation = /\b(anatomyka|blausen|kenhub|animation|3d|flow through|action potential)\b/i.test(
      combinedText
    );
    const isClinicalMri = /\b(mri|ultrasound|echocardiogram|ct\b|endoscop|doppler|fluoroscop|angiogram)\b/i.test(
      combinedText
    );
    const isMicroscopy = /\b(microscop|mitosis|streaming|cell|histolog|perfusion)\b/i.test(combinedText);
    const hasAnatomicalContext =
      /\b(anatomy|anatomical|physiology|organ|human|medical|clinical|cardiac|ventricle|atrium|pulmonary|vascular|artery|vein|nephron|kidney|femur|bone|skeleton|neuron|brain|muscle|sarcomere|biology|morphology|dissection)\b/i.test(
        combinedText
      );
    const looksLikeEntertainmentOrMovie =
      /\b(film|movie|cinema|silent film|trailer|music video|hero|romance|drama|comedy|19[0-8]\d|actor|actress|directed by|screenplay|box office|song)\b/i.test(
        combinedText
      ) || /\(\d{4}\)/.test(rawTitle);

    if (looksLikeEntertainmentOrMovie && !hasAnatomicalContext && !isClinicalMri && !isMedicalAnimation) {
      continue;
    }

    const videoKind = isClinicalMri
      ? 'Clinical / MRI Footage'
      : isMedicalAnimation
      ? '3D Anatomy Animation'
      : isMicroscopy
      ? 'Microscopy Footage'
      : 'Educational Video';

    const sourceName = /\bblausen\b/i.test(combinedText)
      ? 'Blausen Medical · Wikimedia Commons'
      : /\bkenhub\b/i.test(combinedText)
      ? 'Kenhub · Wikimedia Commons'
      : /\bopenstax\b/i.test(combinedText)
      ? 'OpenStax · Wikimedia Commons'
      : 'Wikimedia Commons';

    let score = 100;
    if (titleLower.includes(cleanTopic.toLowerCase())) score += 80;
    if (hasAnatomicalContext) score += 140;
    if (isMedicalAnimation || isClinicalMri || isMicroscopy) score += 110;
    if (!hasAnatomicalContext && !isClinicalMri && !isMedicalAnimation && !isMicroscopy) score -= 90;
    if (/\b(pronunciation|spoken wikipedia)\b/i.test(combinedText)) score -= 250;

    if (score < 80) continue;

    videos.push({
      title: rawTitle,
      description: desc ? desc.slice(0, 190) : `${videoKind} illustrating ${cleanTopic}.`,
      sourceName,
      originalUrl: vi?.descriptionurl
        ? String(vi.descriptionurl)
        : `https://commons.wikimedia.org/wiki/${encodeURIComponent(String(pg.title || ''))}`,
      videoUrl: finalSources[0].url,
      videoSources: finalSources,
      videoKind,
      _score: score,
    });
  }

  return videos
    .sort((a, b) => b._score - a._score)
    .slice(0, maxVideos)
    .map(({ _score: _s, ...v }) => v);
}

export async function fetchVerifiedExplanationMedia(
  _ai: GoogleGenAI | null | undefined,
  userPrompt: string,
  assistantReply: string,
  subject?: string,
  history?: Array<{ role?: string; content?: string }>
): Promise<ChatVisualMediaBundle> {
  const cleanUser = (userPrompt || '').trim();
  const cleanReply = (assistantReply || '').trim();
  if (cleanUser && (TRIVIAL_CHAT_PATTERN.test(cleanUser) || NON_VISUAL_TASK_PATTERN.test(cleanUser)) && cleanReply.length < 240) {
    return { images: [], videos: [] };
  }
  if (!cleanUser && cleanReply.length < 25) return { images: [], videos: [] };

  try {
    const rawQueries = deriveDeterministicVisualQueries(cleanUser, cleanReply, subject || '', history);
    if (rawQueries.length === 0) return { images: [], videos: [] };

    const resolvedKeyPart = rawQueries.map((q) => `${q.kind}:${q.searchQuery}`).join('|').toLowerCase();
    const cacheKey = `${(cleanUser || extractTopicFromReply(cleanReply)).toLowerCase().slice(0, 140)}|${resolvedKeyPart.slice(0, 120)}|${(subject || '').toLowerCase()}`;
    if (cleanUser || cleanReply) {
      const cached = getCachedVisualBundle(cacheKey);
      if (cached) return cached;
    }

    // AI Chat fetches verified images only (no videos)
    const slotCandsList = await Promise.all(
      rawQueries.slice(0, 2).map(async (qSpec) => {
        const searchQuery = String(qSpec?.searchQuery || '').trim();
        if (!searchQuery || searchQuery.length < 2) return { qSpec, searchQuery, cands: [] as ScientificImageCandidate[] };
        const kind = (['person', 'animal', 'anatomy', 'science', 'nature', 'general'].includes(qSpec?.kind)
          ? qSpec.kind
          : 'general') as 'person' | 'animal' | 'anatomy' | 'science' | 'nature' | 'general';
        const cands = await gatherScientificImageCandidates(searchQuery, kind, {
          preferDiagram: qSpec.wantDiagram === true,
          preferPhoto: qSpec.wantDiagram === false,
          altSearchQuery: qSpec.altSearchQuery,
          roleHint: qSpec.roleHint,
        });
        return { qSpec, searchQuery, cands };
      })
    );
    const videos: ChatExplanationVideo[] = [];

    // Phase 2: Fast deterministic selection & parallel live URL verification (no slow/quota-limited LLM calls!)
    const seenPrimaryUrls = new Set<string>();
    const resolvedPerSlot = await Promise.all(
      slotCandsList.map(async (slot) => {
        const { qSpec, searchQuery, cands } = slot;
        if (cands.length === 0) return null;

        const trusted = cands.filter((c) => isTrustedFastCdn(c.url));
        const pool = trusted.length > 0 ? trusted : cands;
        const ordered = [
          ...pool.filter((c) => !seenPrimaryUrls.has(c.url)),
          ...pool.filter((c) => seenPrimaryUrls.has(c.url)),
        ];
        const topSlice = ordered.slice(0, qSpec.kind === 'person' ? 3 : 4);
        const liveFlags = await Promise.all(topSlice.map((cand) => verifyLiveImageUrl(cand.url, 1100)));
        const verifiedCandidates = topSlice.filter((_, i) => liveFlags[i]);
        if (verifiedCandidates.length === 0) return null;

        const primary = verifiedCandidates.find((c) => !seenPrimaryUrls.has(c.url)) || verifiedCandidates[0];
        seenPrimaryUrls.add(primary.url);
        const fallbackUrls = verifiedCandidates
          .filter((c) => c.url !== primary.url && (qSpec.kind !== 'person' || c.score >= Math.max(1050, primary.score - 250)))
          .map((c) => c.url);
        const rawDesc = String(primary.description || '')
          .replace(/&amp;/g, '&')
          .replace(/&quot;/g, '"')
          .replace(/&#39;/g, "'")
          .replace(/&lt;/g, '<')
          .replace(/&gt;/g, '>')
          .replace(/\s+/g, ' ')
          .trim();
        const isPersonResult = qSpec.kind === 'person';
        const isNoisyMeta =
          !rawDesc ||
          rawDesc.length <= 18 ||
          rawDesc.length > 130 ||
          /https?:\/\/|Illustration from|Connexions Web site|Attribution|sculpt|jardin/i.test(rawDesc);
        const finalCaption =
          isPersonResult && primary.title
            ? primary.wikiDescription
              ? `${primary.title} — ${primary.wikiDescription}`
              : `Portrait of ${primary.title}`
            : String(isNoisyMeta ? qSpec?.caption || searchQuery : rawDesc).trim();

        return {
          url: primary.url,
          caption: finalCaption,
          sourceName: primary.sourceName,
          sourceUrl: primary.sourceUrl,
          mediaType: primary.mediaType,
          ...(fallbackUrls.length > 0 ? { fallbackUrls } : {}),
        } as ChatExplanationImage;
      })
    );

    const images: ChatExplanationImage[] = [];
    const seenOut = new Set<string>();
    for (const item of resolvedPerSlot) {
      if (item && !seenOut.has(item.url)) {
        seenOut.add(item.url);
        images.push(item);
      }
    }

    const bundle = { images, videos };
    if (images.length > 0 || videos.length > 0) {
      setCachedVisualBundle(cacheKey, bundle);
    }
    return bundle;
  } catch {
    return { images: [], videos: [] };
  }
}

export async function fetchVerifiedExplanationImages(
  ai: GoogleGenAI,
  userPrompt: string,
  assistantReply: string,
  subject?: string
): Promise<ChatExplanationImage[]> {
  const bundle = await fetchVerifiedExplanationMedia(ai, userPrompt, assistantReply, subject);
  return bundle.images;
}

function applyCorsHeaders(req: any, res: any): boolean {
  const origin = typeof req?.headers?.origin === 'string' ? req.headers.origin : '';
  let allowed = false;
  if (origin) {
    try {
      const parsed = new URL(origin);
      const host = parsed.hostname.toLowerCase();
      if (host === 'localhost' || host === '127.0.0.1') allowed = true;
      else if (
        parsed.protocol === 'https:' &&
        (host.endsWith('.vercel.app') || host.endsWith('.run.app'))
      ) {
        allowed = true;
      }
    } catch {
      allowed = false;
    }
  }

  res.setHeader('Vary', 'Origin');
  if (origin && allowed) {
    res.setHeader('Access-Control-Allow-Origin', origin);
  } else if (!origin) {
    res.setHeader('Access-Control-Allow-Origin', '*');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-gemini-key');
  res.setHeader('Access-Control-Max-Age', '86400');

  if (req?.method === 'OPTIONS') {
    if (typeof res.sendStatus === 'function') {
      res.sendStatus(200);
    } else {
      res.statusCode = 200;
      res.end();
    }
    return true;
  }
  return false;
}

async function generateWithModelFallback(
  ai: GoogleGenAI,
  contents: any[],
  systemInstruction?: string,
  timeoutMs: number = 12000
) {
  const baseModels = ['gemini-3.5-flash-lite', 'gemini-helium', 'gemini-4-hydrogen'];
  const activeModels = baseModels.filter((m) => !isChatModelCooled(m));
  const candidateModels = activeModels.length > 0 ? activeModels : [baseModels[0]];
  const backoffDelays = [0, 250];
  let lastError: any = null;

  for (let round = 0; round < backoffDelays.length; round++) {
    if (backoffDelays[round] > 0) {
      await new Promise((r) => setTimeout(r, backoffDelays[round]));
    }
    for (const model of candidateModels) {
      const modelTimeout =
        model === 'gemini-4-hydrogen'
          ? Math.min(Math.max(timeoutMs, 10000), 13500)
          : Math.min(timeoutMs, 9500);
      try {
        const config: any = {};
        if (model === 'gemini-4-hydrogen') {
          config.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
        } else {
          config.thinkingConfig = { thinkingLevel: ThinkingLevel.MINIMAL };
        }
        if (systemInstruction) {
          config.systemInstruction = systemInstruction;
        }

        const generatePromise = ai.models.generateContent({
          model,
          contents,
          config,
        });
        generatePromise.catch(() => {});

        const timeoutPromise = new Promise((_, reject) =>
          setTimeout(
            () =>
              reject(
                new Error(
                  `Timeout: Model ${model} took longer than ${Math.round(modelTimeout / 1000)} seconds`
                )
              ),
            modelTimeout
          )
        );

        const response = (await Promise.race([generatePromise, timeoutPromise])) as any;
        CHAT_MODEL_COOLDOWN_UNTIL.delete(model);
        return response;
      } catch (err: any) {
        lastError = err;
        recordChatModelError(model, err);
        const msg = err?.message || String(err);
        console.warn(`[SmartSolve AI] Model ${model} attempt failed (${msg.slice(0, 90)})`);
      }
    }
    if (lastError && !isTransient503Error(lastError)) {
      break;
    }
  }
  throw lastError || new Error('All AI models are temporarily busy or quota-limited.');
}

export default async function handler(req: any, res: any) {
  try {
    if (applyCorsHeaders(req, res)) {
      return;
    }

    if (req.method !== 'POST') {
      res.statusCode = 405;
      res.setHeader('Content-Type', 'application/json');
      return res.end(JSON.stringify({ error: 'Method Not Allowed' }));
    }

    let body = req.body || {};
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch {
        body = {};
      }
    }

    const {
      message,
      history,
      imageData,
      mimeType,
      audioData,
      audioMimeType,
      attachments,
      subject,
    } = body;
    const problemContext = body.problemContext || body.context;
    const preferredLanguage = body.preferredLanguage || body.language || 'English';
    const shouldStream = Boolean(body.stream) || Boolean(req.headers?.accept?.includes('text/event-stream'));

    if (!message && !body.reply && !imageData && !audioData && (!attachments || attachments.length === 0)) {
      res.statusCode = 400;
      res.setHeader('Content-Type', 'application/json');
      return res.end(JSON.stringify({ error: 'Please provide a message, question, image, or audio recording.' }));
    }

    // Fast web image search does not require Gemini AI quota or API keys
    if (body.action === 'fetch_images') {
      const media = await Promise.race([
        fetchVerifiedExplanationMedia(
          null,
          String(message || ''),
          String(body.reply || ''),
          subject,
          Array.isArray(history) ? history : undefined
        ),
        new Promise<{ images: any[]; videos: any[] }>((resolve) =>
          setTimeout(() => resolve({ images: [], videos: [] }), 6500)
        ),
      ]);
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json');
      return res.end(
        JSON.stringify({
          success: true,
          images: Array.isArray(media?.images) ? media.images : [],
          videos: [],
        })
      );
    }

    const isValidKey = (v: unknown) => {
      const s = typeof v === 'string' ? v.trim() : '';
      return !s || s === 'MY_GEMINI_API_KEY' || s === 'YOUR_GEMINI_API_KEY' || s.length < 16 ? '' : s;
    };
    const headerKey =
      (req.headers?.['x-gemini-key'] as string) ||
      (req.headers?.['authorization'] as string)?.replace(/^Bearer\s+/i, '') ||
      '';
    const serverKey =
      [
        process.env.GEMINI_API_KEY,
        process.env.GOOGLE_GENAI_API_KEY,
        process.env.GOOGLE_API_KEY,
        process.env.GEMINI_KEY,
        process.env.GENAI_API_KEY,
        process.env.VITE_GEMINI_API_KEY,
        process.env.VITE_GOOGLE_API_KEY,
        process.env.API_KEY,
      ]
        .map(isValidKey)
        .find(Boolean) || '';
    const apiKey = serverKey || isValidKey(headerKey) || isValidKey(body.apiKey) || '';

    if (!apiKey) {
      res.statusCode = 503;
      res.setHeader('Content-Type', 'application/json');
      return res.end(
        JSON.stringify({
          error:
            'Server AI configuration missing (GEMINI_API_KEY). Add GEMINI_API_KEY in Vercel Environment Variables and redeploy.',
        })
      );
    }

    const isCustomNonEnglish =
      preferredLanguage &&
      !preferredLanguage.toLowerCase().startsWith('english');

    const now = new Date();
    const resolvedTimeZone =
      (typeof body.clientTimeZone === 'string' && body.clientTimeZone.trim()) ||
      Intl.DateTimeFormat().resolvedOptions().timeZone ||
      'UTC';
    const resolvedClientTime =
      (typeof body.clientTime === 'string' && body.clientTime.trim()) ||
      now.toLocaleString('en-US', {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        second: '2-digit',
        hour12: true,
        timeZone: resolvedTimeZone,
      });
    const resolvedIsoTime =
      (typeof body.clientIsoTime === 'string' && body.clientIsoTime.trim()) ||
      now.toISOString();

    const detectedIntent = detectChatIntent(
      typeof message === 'string' ? message : '',
      resolvedIsoTime,
      resolvedTimeZone
    );
    const systemPrompt = buildDynamicSystemPrompt({
      resolvedClientTime,
      resolvedTimeZone,
      resolvedIsoTime,
      preferredLanguage,
      problemContext,
      subject,
      intent: detectedIntent,
    });

    const chatContents: any[] = [];

    // Reconstruct recent conversation history (prune old heavy base64 to keep payload lightweight and fast)
    if (Array.isArray(history) && history.length > 0) {
      for (const h of history.slice(-20)) {
        if (!h.content && (!h.attachments || h.attachments.length === 0)) continue;
        const parts: any[] = [];

        if (Array.isArray(h.attachments)) {
          for (const att of h.attachments) {
            if (att.name) {
              parts.push({ text: `[Attached: ${att.name}]` });
            }
          }
        }

        if (h.content) {
          parts.push({ text: h.content });
        }

        if (parts.length > 0) {
          chatContents.push({
            role: h.role === 'user' ? 'user' : 'model',
            parts,
          });
        }
      }
    }

    const currentParts: any[] = [];
    const addedHashes = new Set<string>();

    const appendInlinePart = (dataStr: string, rawMime?: string) => {
      if (!dataStr) return;
      const cleanData = dataStr.includes(';base64,')
        ? dataStr.split(';base64,')[1]
        : dataStr;
      if (!cleanData || addedHashes.has(cleanData)) return;
      addedHashes.add(cleanData);

      let mime = (rawMime || 'image/jpeg').trim();
      if (mime.includes(';')) mime = mime.split(';')[0].trim();

      currentParts.push({
        inlineData: {
          mimeType: mime,
          data: cleanData,
        },
      });
    };

    if (Array.isArray(attachments)) {
      for (const att of attachments) {
        if (att.data) appendInlinePart(att.data, att.mimeType);
      }
    }
    if (imageData) appendInlinePart(imageData, mimeType || 'image/jpeg');
    if (audioData) appendInlinePart(audioData, audioMimeType || 'audio/webm');

    let textPrompt = message || '';
    const attachedImagesCount =
      (Array.isArray(attachments)
        ? attachments.filter((a: any) => a?.data && (!a?.mimeType || String(a.mimeType).startsWith('image/'))).length
        : 0) + (imageData ? 1 : 0);
    const hasAttachedAudio =
      Boolean(audioData) ||
      (Array.isArray(attachments) &&
        attachments.some((a: any) => a?.data && String(a?.mimeType || '').startsWith('audio/')));

    if (!textPrompt && hasAttachedAudio && attachedImagesCount === 0) {
      textPrompt = `Listen to this voice note, briefly note what was asked, and write out a clear, well-spaced, step-by-step explanation${isCustomNonEnglish ? ` in ${preferredLanguage}` : ''}.`;
    } else if (!textPrompt && attachedImagesCount > 1) {
      textPrompt = `Inspect all ${attachedImagesCount} attached images carefully in order and provide a clear, well-spaced, step-by-step explanation or solution for every question shown${isCustomNonEnglish ? ` in ${preferredLanguage}` : ''}.`;
    } else if (!textPrompt && (attachedImagesCount === 1 || hasAttachedAudio)) {
      textPrompt = `Inspect the attached ${hasAttachedAudio ? 'voice note and image' : 'image'} carefully and provide a clear, well-spaced, step-by-step explanation${isCustomNonEnglish ? ` in ${preferredLanguage}` : ''}.`;
    }
    if (isCustomNonEnglish && textPrompt) {
      textPrompt += `\n\n[Respond in ${preferredLanguage}]`;
    }
    if (textPrompt) {
      currentParts.push({ text: textPrompt });
    }

    chatContents.push({ role: 'user', parts: currentParts });

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    // 1. Streaming SSE Response (instant first-token delivery)
    if (shouldStream) {
      res.statusCode = 200;
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      if (typeof res.flushHeaders === 'function') {
        res.flushHeaders();
      }
      res.write(': connected\n\n');

      let clientClosed = false;
      if (typeof res.on === 'function') {
        res.on('close', () => {
          if (!res.writableEnded) {
            clientClosed = true;
          }
        });
      }

      const hasMediaAttachments = attachedImagesCount > 0 || hasAttachedAudio;
      const baseModels = ['gemini-3.5-flash-lite', 'gemini-helium', 'gemini-4-hydrogen'];
      const activeModels = baseModels.filter((m) => !isChatModelCooled(m));
      const candidateModels = activeModels.length > 0 ? activeModels : [baseModels[0]];
      const retryDelays = [0];

      let streamSuccess = false;
      let lastStreamErr: any = null;

      try {
        outerLoop: for (let round = 0; round < retryDelays.length; round++) {
          if (clientClosed) break;
          if (retryDelays[round] > 0) {
            await new Promise((r) => setTimeout(r, retryDelays[round]));
          }
          for (const model of candidateModels) {
            if (clientClosed) break outerLoop;
            let firstChunkEmitted = false;
            let handshakeTimer: ReturnType<typeof setTimeout> | null = null;
            try {
              const streamConfig: any = {
                systemInstruction: systemPrompt,
              };
              if (model === 'gemini-4-hydrogen') {
                streamConfig.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
              } else {
                streamConfig.thinkingConfig = { thinkingLevel: ThinkingLevel.MINIMAL };
              }
              const handshakeTimeoutMs =
                model === 'gemini-4-hydrogen'
                  ? hasMediaAttachments
                    ? 15000
                    : 10000
                  : hasMediaAttachments
                    ? 12000
                    : 7500;
              const streamPromise = ai.models.generateContentStream({
                model,
                contents: chatContents,
                config: streamConfig,
              });
              streamPromise.catch(() => {});

              const stream = (await Promise.race([
                streamPromise,
                new Promise<never>((_, reject) => {
                  handshakeTimer = setTimeout(
                    () => reject(new Error(`Stream handshake timeout on ${model}`)),
                    handshakeTimeoutMs
                  );
                }),
              ])) as AsyncIterable<any>;

              if (handshakeTimer) {
                clearTimeout(handshakeTimer);
                handshakeTimer = null;
              }

              for await (const chunk of stream) {
                if (clientClosed) break;
                const text = chunk.text || '';
                if (text) {
                  if (!firstChunkEmitted) {
                    CHAT_MODEL_COOLDOWN_UNTIL.delete(model);
                    firstChunkEmitted = true;
                  }
                  res.write(`data: ${JSON.stringify({ text })}\n\n`);
                  if (typeof (res as any).flush === 'function') {
                    (res as any).flush();
                  }
                }
              }
              if (firstChunkEmitted || clientClosed) {
                streamSuccess = true;
                break outerLoop;
              }
              throw new Error(`Empty stream returned by ${model}`);
            } catch (modelErr: any) {
              lastStreamErr = modelErr;
              if (handshakeTimer) {
                clearTimeout(handshakeTimer);
                handshakeTimer = null;
              }
              recordChatModelError(model, modelErr);
              console.warn(`[api/chat] Model ${model} stream error:`, String(modelErr?.message || modelErr).slice(0, 120));
              if (firstChunkEmitted || clientClosed) {
                streamSuccess = true;
                break outerLoop;
              }
            }
          }
        }

        if (!streamSuccess && !clientClosed) {
          // Single bounded non-streaming fallback on the healthiest remaining model
          const remainingHealthy = baseModels.filter((m) => !isChatModelCooled(m));
          const fallbackModel = remainingHealthy[0] || candidateModels[0] || 'gemini-3.5-flash-lite';
          const fallbackConfig: any = {
            systemInstruction: systemPrompt,
            thinkingConfig: {
              thinkingLevel:
                fallbackModel === 'gemini-4-hydrogen' ? ThinkingLevel.LOW : ThinkingLevel.MINIMAL,
            },
          };
          const runSingleFallback = async (client: GoogleGenAI) => {
            const p = client.models.generateContent({
              model: fallbackModel,
              contents: chatContents,
              config: fallbackConfig,
            });
            p.catch(() => {});
            return (await Promise.race([
              p,
              new Promise<never>((_, reject) =>
                setTimeout(() => reject(lastStreamErr || new Error('The AI service is currently busy.')), 9000)
              ),
            ])) as any;
          };

          let fallbackRes: any = null;
          try {
            fallbackRes = await runSingleFallback(ai);
          } catch (err: any) {
            if (serverKey && serverKey !== apiKey) {
              const fallbackAi = new GoogleGenAI({
                apiKey: serverKey,
                httpOptions: {
                  headers: {
                    'User-Agent': 'aistudio-build',
                  },
                },
              });
              fallbackRes = await runSingleFallback(fallbackAi);
            } else {
              throw err || lastStreamErr;
            }
          }
          const text = fallbackRes?.text?.trim() || '';
          if (text) {
            CHAT_MODEL_COOLDOWN_UNTIL.delete(fallbackModel);
            res.write(`data: ${JSON.stringify({ text })}\n\n`);
          } else if (lastStreamErr) {
            throw lastStreamErr;
          }
        }

        if (!clientClosed && !res.writableEnded && !res.destroyed) {
          res.write('data: [DONE]\n\n');
        }
      } finally {
        if (!res.writableEnded && !res.destroyed) {
          res.end();
        }
      }
      return;
    }

    // 2. Standard JSON Response
    let response: any;
    try {
      response = await generateWithModelFallback(ai, chatContents, systemPrompt, 15000);
    } catch (err: any) {
      if (serverKey && serverKey !== apiKey) {
        try {
          const fallbackAi = new GoogleGenAI({ apiKey: serverKey, httpOptions: { headers: { 'User-Agent': 'aistudio-build' } } });
          response = await generateWithModelFallback(fallbackAi, chatContents, systemPrompt, 15000);
        } catch (fbErr) {
          throw fbErr;
        }
      } else {
        throw err;
      }
    }

    const replyText = response?.text?.trim() || '';
    let images: any[] = [];
    if (replyText.length > 40 && shouldFetchChatVisuals(textPrompt, replyText, subject, history)) {
      try {
        const media = await Promise.race([
          fetchVerifiedExplanationMedia(ai, textPrompt, replyText, subject, history),
          new Promise<{ images: any[]; videos: any[] }>((resolve) =>
            setTimeout(() => resolve({ images: [], videos: [] }), 5500)
          ),
        ]);
        images = media?.images || [];
      } catch {
        images = [];
      }
    }

    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json');
    return res.end(
      JSON.stringify({
        success: true,
        reply: replyText,
        images,
        videos: [],
      })
    );
  } catch (error: any) {
    console.error('API /api/chat error:', error);
    const rawMsg = error?.message || String(error);
    const isRateLimit =
      rawMsg.includes('429') ||
      rawMsg.includes('Resource has been exhausted') ||
      rawMsg.includes('quota');
    const is503 =
      rawMsg.includes('503') ||
      rawMsg.includes('high demand') ||
      rawMsg.includes('UNAVAILABLE');

    let userFriendlyError = 'The AI assistant encountered an issue. Please tap Retry.';
    if (isRateLimit) {
      userFriendlyError =
        'Free-tier AI quota reached temporarily. Upgrading to a paid tier or selecting a billing-enabled API key in Settings > Secrets increases your quota.';
    } else if (is503) {
      userFriendlyError =
        'The AI reasoning model is momentarily busy with high traffic. Please wait a few seconds and tap Retry.';
    } else if (rawMsg.includes('API_KEY_INVALID') || rawMsg.includes('API key not valid') || rawMsg.includes('PERMISSION_DENIED')) {
      userFriendlyError =
        'Please check or update your Gemini API key in Settings > Secrets.';
    } else if (rawMsg.includes('INVALID_ARGUMENT')) {
      userFriendlyError =
        'The audio or image attachment could not be decoded. Please try again with a clear photo or re-record the voice note.';
    } else if (rawMsg) {
      userFriendlyError = rawMsg;
    }

    if (res.headersSent) {
      if (!res.writableEnded) {
        try {
          res.write(`data: ${JSON.stringify({ error: userFriendlyError })}\n\n`);
          res.write('data: [DONE]\n\n');
          res.end();
        } catch {
          // Ignore write errors on closed sockets
        }
      }
      return;
    }

    res.statusCode = isRateLimit ? 429 : is503 ? 503 : 500;
    res.setHeader('Content-Type', 'application/json');
    return res.end(
      JSON.stringify({
        error: userFriendlyError,
      })
    );
  }
}
