/** Made up. Who can be named with `@` in a report. */
export const PEOPLE = [
  { id: 'mei', label: 'Mei Lin', meta: 'Office' },
  { id: 'jose', label: 'José Ortega', meta: 'Heating' },
  { id: 'priya', label: 'Priya Sharma', meta: 'Water' },
  { id: 'sam', label: 'Sam Carter', meta: 'Electric' },
  { id: 'tom', label: 'Tom Becker', meta: 'Storeroom' },
];
/** Those who go to the customers. */
export const CREW = PEOPLE.filter(({ id }) => ['jose', 'priya', 'sam'].includes(id));
/** Whose phone this is. */
export const ME = 'jose';
export const nameOf = (id: string) => PEOPLE.find((person) => person.id === id)?.label ?? id;
