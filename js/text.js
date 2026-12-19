// Text helpers without DOM and without app state (#96): they load in the browser and in Node (tests/einheit/).

// Normalises a name for comparing: lower case, without „(Ph. Eur.)“, single spaces.
export const norm = (s) =>
    (s || '')
        .toLowerCase()
        .replace(/\(ph\.\s*eur\.\)/g, '')
        .replace(/[\s ]+/g, ' ')
        .trim();
