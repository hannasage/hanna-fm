/** What the map draws. The shape is the contract of `getMapMonth`: a later change swaps the source and keeps the shape. */

export type MapNodeKind = "family" | "genre" | "artist";

export type MapNode = {
  /** Unique within a month, and the same key names the same dot in every month. */
  key: string;
  kind: MapNodeKind;
  name: string;
  /** The id of the genre family, as the family file names it. A family dot carries its own id. */
  family: string;
  /** Minutes played in the month. */
  minutes: number;
  x: number;
  y: number;
  z: number;
};

/** A link between two dots, by key. The weight is above 0 and at most 1. */
export type MapEdge = { a: string; b: string; weight: number };

export type MapMonth = {
  /** The month shown, as `YYYY-MM`. */
  month: string;
  /** Every month the map has, oldest first, as `YYYY-MM`. */
  months: string[];
  nodes: MapNode[];
  edges: MapEdge[];
};

/** A track of one artist, by minutes played in the whole library. */
export type TopTrack = { name: string; minutes: number };
