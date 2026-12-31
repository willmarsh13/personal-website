export type Source = 'calendar' | 'email' | 'csv' | 'assistant' | 'text' | 'manual' | 'sample';

export interface Airport {
  iata: string;
  icao: string;
  name: string;
  city: string;
  country: string;
  lat: number;
  lon: number;
  /** Size and scheduled service, used to choose between airports in one city. */
  score: number;
}

export interface Flight {
  id: string;
  /** Local departure date, YYYY-MM-DD. */
  date: string;
  /** Local departure time, HH:MM. Only used for ordering. */
  time?: string;
  from: string;
  to: string;
  /** IATA airline code. */
  airline?: string;
  /** Digits only. */
  number?: string;
  tail?: string;
  source: Source;
  /** Airports the destination could be, when only a city was given. */
  toOptions?: string[];
  /** Set when part of the flight was inferred and should be checked. */
  check?: string;
  include: boolean;
}

export type Draft = Omit<Flight, 'id' | 'include'>;

export interface ImportResult {
  drafts: Draft[];
  /** Canceled flights that were left out. */
  canceled: number;
  /** Files or entries that looked like flights but could not be read. */
  problems: string[];
}

export type Units = 'mi' | 'km';
