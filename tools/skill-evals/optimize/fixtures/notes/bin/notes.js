#!/usr/bin/env node
import { importNotes } from '../src/import.js';
import { report } from '../src/report.js';
import { find } from '../src/search.js';

const [command, ...rest] = process.argv.slice(2);
if (command === 'find') console.log(JSON.stringify(find(rest.join(' '))));
else if (command === 'import') importNotes(rest[0]);
else if (command === 'report') console.log(report());
else console.error('usage: notes find <words> | import <file.jsonl> | report');
