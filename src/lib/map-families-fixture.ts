/**
 * The family file as the site reads it until `config/genre-families.json` lands: invented families in the same shape.
 * A test checks that this equals the fixture file the tests keep, so the two cannot drift. Delete this file when the real file arrives.
 */
export const FIXTURE_FAMILY_FILE = {
  families: [
    { id: "rock", name: "Rock", color: "#777722" },
    { id: "electronic", name: "Electronic", color: "#358226" },
    { id: "hip-hop", name: "Hip hop", color: "#268264" },
    { id: "jazz", name: "Jazz", color: "#2e7aa0" },
    { id: "classical", name: "Classical", color: "#5f68d1" },
    { id: "folk", name: "Folk", color: "#a947ca" },
    { id: "pop", name: "Pop", color: "#c63997" },
    { id: "metal", name: "Metal", color: "#c84359" },
  ],
};
