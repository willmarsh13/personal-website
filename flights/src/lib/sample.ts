import type { Draft } from './types';

/** Made-up trips for people who want to look before adding their own. */
const TRIPS: [string, string, string, string, string?][] = [
  ['01-09', 'DL2245', 'ATL', 'DEN', 'N301DN'], ['01-12', 'DL1180', 'DEN', 'ATL', 'N117DX'],
  ['02-14', 'DL0905', 'ATL', 'MIA', 'N301DN'], ['02-17', 'DL1422', 'MIA', 'ATL', 'N852DN'],
  ['03-20', 'DL0072', 'ATL', 'AMS', 'N176DN'], ['03-24', 'KL1697', 'AMS', 'LIS'], ['03-30', 'DL0273', 'LIS', 'JFK', 'N176DN'], ['03-30', 'DL0453', 'JFK', 'ATL', 'N117DX'],
  ['04-18', 'DL2901', 'ATL', 'CHA', 'N301DN'], ['05-22', 'DL0516', 'ATL', 'SEA', 'N301DN'], ['05-22', 'AS0111', 'SEA', 'ANC'], ['05-30', 'DL0950', 'ANC', 'ATL', 'N852DN'],
  ['07-02', 'DL0295', 'ATL', 'HND', 'N503DN'], ['07-09', 'JL0905', 'HND', 'OKA'], ['07-13', 'JL0906', 'OKA', 'HND'], ['07-16', 'DL0294', 'HND', 'ATL', 'N503DN'],
  ['09-04', 'DL1330', 'ATL', 'LAX', 'N301DN'], ['09-08', 'DL0701', 'LAX', 'ATL', 'N117DX'],
  ['10-15', 'DL0104', 'ATL', 'GRU', 'N176DN'], ['10-22', 'LA3264', 'GRU', 'GIG'], ['10-27', 'DL0060', 'GIG', 'ATL', 'N176DN'],
  ['11-25', 'DL0388', 'ATL', 'BOS', 'N852DN'], ['11-29', 'DL1977', 'BOS', 'ATL', 'N301DN'],
];

export const sampleFlights = (year: number): Draft[] => TRIPS.map(([day, code, from, to, tail]) => ({
  date: `${year}-${day}`, from, to, tail, airline: code.slice(0, 2), number: String(+code.slice(2)), source: 'sample',
}));
