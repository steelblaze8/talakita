/** Sample files for import tests. */
import { csvFile, jsonFile } from '../utils/files.ts';

/** A menu CSV with a BOM, a duplicate (different case), a quoted name, a bad price and a comma price. */
export const MENU_CSV = csvFile(
  'menu.csv',
  '﻿Name,Category,Price\nadobo,meals,95\n"Sinigang, pork",Meals,₱110.00\nTea,Drinks,abc\nParty tray,Specials,"1,089.00"\n',
);

export const CSV_WITHOUT_HEADER = csvFile('x.csv', 'product,cost\nA,1\n');

export const NOT_A_BACKUP = jsonFile('notes.json', { hello: 1 });
export const EMPTY_JSON = jsonFile('x.json', {});
export const FROM_NEWER_VERSION = jsonFile('future.json', { app: 'TalaKita', schemaVersion: 99 });
export const MENU_FILE = jsonFile('menu.json', { app: 'TalaKita', schemaVersion: 1, kind: 'menu', products: [] });
