// Guides that have an interactive guide of their own: shown as "See it work →" on the guide's row.
// SQL on FHIR is the first. A second guide adds its route under guides/ and an entry here; rows
// without one look as they always did.

export interface InteractiveGuide {
  /** Where it lives. It opens whatever the visitor's scope settings are. */
  path: string;
  label: string;
}

export const INTERACTIVE_GUIDES: Readonly<Record<string, InteractiveGuide>> = {
  'hl7.fhir.uv.sql-on-fhir': { path: '/browsr/guides/sql-on-fhir', label: 'See it work' },
};

/** The SQL on FHIR guide's id in the guide list (the v2.0.0 package was renamed at v3). */
export const SQL_ON_FHIR_ID = 'hl7.fhir.uv.sql-on-fhir';
