/** IATA code, ICAO code, name. Covers the carriers most people fly. */
const TABLE = `AA AAL American Airlines
AC ACA Air Canada
AD AZU Azul
AF AFR Air France
AI AIC Air India
AM AMX Aeromexico
AR ARG Aerolineas Argentinas
AS ASA Alaska Airlines
AT RAM Royal Air Maroc
AV AVA Avianca
AY FIN Finnair
AZ ITY ITA Airways
B6 JBU JetBlue
BA BAW British Airways
BG BBC Biman Bangladesh Airlines
BI RBA Royal Brunei Airlines
BR EVA EVA Air
BT BTI airBaltic
BW BWA Caribbean Airlines
CA CCA Air China
CI CAL China Airlines
CM CMP Copa Airlines
CX CPA Cathay Pacific
CZ CSN China Southern Airlines
DE CFG Condor
DL DAL Delta Air Lines
DY NOZ Norwegian
EI EIN Aer Lingus
EK UAE Emirates
EN DLA Air Dolomiti
ET ETH Ethiopian Airlines
EW EWG Eurowings
EY ETD Etihad Airways
F9 FFT Frontier Airlines
FI ICE Icelandair
FJ FJI Fiji Airways
FR RYR Ryanair
FZ FDB flydubai
G3 GLO GOL
G4 AAY Allegiant Air
GA GIA Garuda Indonesia
GF GFA Gulf Air
HA HAL Hawaiian Airlines
HU CHH Hainan Airlines
HX CRK Hong Kong Airlines
IB IBE Iberia
JL JAL Japan Airlines
JQ JST Jetstar
JU ASL Air Serbia
KE KAL Korean Air
KL KLM KLM
KM KMM KM Malta Airlines
KQ KQA Kenya Airways
KU KAC Kuwait Airways
LA LAN LATAM Airlines
LG LGL Luxair
LH DLH Lufthansa
LO LOT LOT Polish Airlines
LS EXS Jet2
LX SWR SWISS
LY ELY El Al
ME MEA Middle East Airlines
MF CXA XiamenAir
MH MAS Malaysia Airlines
MM APJ Peach
MS MSR EgyptAir
MU CES China Eastern Airlines
MX MXY Breeze Airways
NH ANA ANA
NK NKS Spirit Airlines
NZ ANZ Air New Zealand
OA OAL Olympic Air
OD MXD Batik Air Malaysia
OS AUA Austrian Airlines
OU CTN Croatia Airlines
OZ AAR Asiana Airlines
PC PGT Pegasus
PD POE Porter Airlines
PG BKP Bangkok Airways
PK PIA Pakistan International Airlines
PR PAL Philippine Airlines
QF QFA Qantas
QR QTR Qatar Airways
RJ RJA Royal Jordanian
RO ROT TAROM
S7 SBI S7 Airlines
SA SAA South African Airways
SK SAS SAS
SN BEL Brussels Airlines
SQ SIA Singapore Airlines
SU AFL Aeroflot
SV SVA Saudia
SY SCX Sun Country Airlines
TG THA Thai Airways
TK THY Turkish Airlines
TO TVF Transavia France
HV TRA Transavia
TP TAP TAP Air Portugal
TR TGW Scoot
TS TSC Air Transat
U2 EZY easyJet
UA UAL United Airlines
UL ALK SriLankan Airlines
UX AEA Air Europa
VA VOZ Virgin Australia
VB VIV Viva
VJ VJC VietJet Air
VN HVN Vietnam Airlines
VS VIR Virgin Atlantic
VY VLG Vueling
W6 WZZ Wizz Air
WN SWA Southwest Airlines
WS WJA WestJet
WY OMA Oman Air
XP VXP Avelo Airlines
XQ SXS SunExpress
Y4 VOI Volaris
5J CEB Cebu Pacific
6E IGO IndiGo
7C JJA Jeju Air
9W JAI Jet Airways
AK AXM AirAsia`;

export interface Airline { iata: string; icao: string; name: string }

const all: Airline[] = TABLE.split('\n').map((line) => {
  const [iata, icao, ...name] = line.split(' ');
  return { iata, icao, name: name.join(' ') };
});

const byIata = new Map(all.map((a) => [a.iata, a]));
const byIcao = new Map(all.map((a) => [a.icao, a]));

const plain = (s: string) =>
  s.toLowerCase().replace(/\b(air ?lines?|airways|air lines|inc|ltd)\b/g, '').replace(/[^a-z0-9]/g, '');
const byName = new Map(all.map((a) => [plain(a.name), a]));

export const airlineName = (code?: string) => (code ? byIata.get(code)?.name ?? code : undefined);

/** Accepts DL, DAL, "Delta", "Delta Air Lines" or "Delta Air Lines (DL/DAL)". */
export function findAirline(value?: string): Airline | undefined {
  const v = value?.trim();
  if (!v) return undefined;
  const paren = /\(([A-Z0-9]{2})(?:\/[A-Z]{3})?\)/.exec(v);
  if (paren && byIata.has(paren[1])) return byIata.get(paren[1]);
  return byIata.get(v.toUpperCase()) ?? byIcao.get(v.toUpperCase()) ?? byName.get(plain(v));
}

const wordy = new Set(['AM', 'AT', 'TO', 'AS', 'ME', 'OS', 'SU', 'EN', 'ET', 'DE', 'LA', 'AD', 'PC', 'AI', 'PR', 'MS', 'CA', 'PD']);
const spokenNames = all
  .map((a) => a.name.replace(/ (Air Lines|Airlines|Airways)$/, ''))
  .filter((n) => n.length > 3)
  .sort((a, b) => b.length - a.length)
  .map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
const NAMED = new RegExp(
  `\\b(${spokenNames.join('|')})(?: Air Lines| Airlines| Airways)?\\s*(?:flight|flt\\.?)?\\s*(?:number|no\\.?|#)?\\s*:?\\s*(?:[A-Z][A-Z0-9]\\s?)?(\\d{1,4})\\b`, 'i');

export interface FlightNumber { airline: string; number: string; index: number }

/** Finds the first flight number, such as "DL 1234", "DAL1234" or "Delta 1234". */
export function findFlightNumber(text: string): FlightNumber | undefined {
  const re = /\b([A-Z][A-Z0-9]|[0-9][A-Z]|[A-Z]{3})[\s\u00a0-]?0*([1-9]\d{0,3})\b(?!\s?(?::\d|[AP]M\b|%))/g;
  let hit: FlightNumber | undefined;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const airline = m[1].length === 2 ? byIata.get(m[1]) : byIcao.get(m[1]);
    if (!airline) continue;
    const before = text.slice(Math.max(0, m.index - 16), m.index);
    // "AT 1200" and "10:30 AM 4" are words and times unless the text says flight.
    if (wordy.has(m[1]) && !/fl(igh)?t[\s#:.]*(number|no\.?)?[\s#:]*$|\(\s*$/i.test(before)) {
      if (/\s/.test(m[0]) || /\d\s?$/.test(before)) continue;
    }
    hit = { airline: airline.iata, number: m[2], index: m.index };
    break;
  }
  const named = NAMED.exec(text);
  if (named && (!hit || named.index < hit.index)) {
    const airline = all.find((a) => a.name.toLowerCase().startsWith(named[1].toLowerCase()));
    if (airline) return { airline: airline.iata, number: String(+named[2]), index: named.index };
  }
  return hit;
}
