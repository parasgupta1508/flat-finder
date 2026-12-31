// Adds the private contacts file to a LOCAL build. Never publish a build made with this: run `npm run build` again first.
import { copyFileSync, mkdirSync } from 'node:fs';
mkdirSync('dist/data/private', { recursive: true });
copyFileSync(process.env.CONTACTS || 'C:/Projects/House/dealers/contacts.json', 'dist/data/private/contacts.json');
console.log('Contacts added to dist. For this computer only.');
