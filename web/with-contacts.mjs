// Adds the dealers' contacts file to the build. Used for the live page too: the owner has the dealers' agreement to show the numbers.
import { copyFileSync, mkdirSync } from 'node:fs';
mkdirSync('dist/data/private', { recursive: true });
copyFileSync(process.env.CONTACTS || 'C:/Projects/House/dealers/contacts.json', 'dist/data/private/contacts.json');
console.log('Contacts added to dist. Publishing it makes the numbers public.');
