import type { Instrument } from './types';
import { guitar } from './guitar';
import { ukulele, charango } from './others';

export const INSTRUMENTS: Instrument[] = [guitar, ukulele, charango];
export const instrumentById = (id: string) => INSTRUMENTS.find((i) => i.id === id) ?? guitar;
