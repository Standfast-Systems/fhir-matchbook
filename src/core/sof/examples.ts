// The SQL on FHIR walkthrough's example data. Every patient, the clinic and its codes are invented.
// The four views are real ViewDefinition resources (SQL on FHIR v2.0.0) that a visitor can copy
// and run on any conforming runner; test/sof.test.ts holds them to the reference runner.

import type { Resource, ViewDefinition } from './runner.ts';

export type ResourceType = 'Patient' | 'Observation' | 'Condition';
export const RESOURCE_TYPES: readonly ResourceType[] = ['Patient', 'Observation', 'Condition'];

export const DATA: Record<ResourceType, Resource[]> = {
  Patient: [
    {
      resourceType: 'Patient',
      id: 'pat-1',
      identifier: [
        { system: 'http://lakeview.example/mrn', value: 'MRN-004417' },
        { system: 'http://payer.example/member', value: 'W8842201' },
      ],
      name: [
        { use: 'official', family: 'Okafor', given: ['Renee', 'A.'] },
        { use: 'nickname', given: ['Ren'] },
      ],
      telecom: [
        { system: 'phone', use: 'home', value: '937-555-0142' },
        { system: 'phone', use: 'mobile', value: '937-555-0199' },
        { system: 'email', value: 'renee.okafor@example.org' },
      ],
      gender: 'female',
      birthDate: '1968-03-14',
      address: [
        { use: 'home', line: ['212 Tannery Row', 'Apt 4'], city: 'Dayton', state: 'OH', postalCode: '45402-4410' },
        { use: 'work', line: ['900 Depot St'], city: 'Kettering', state: 'OH', postalCode: '45429' },
      ],
      managingOrganization: { reference: 'Organization/lakeview-clinic' },
    },
    {
      resourceType: 'Patient',
      id: 'pat-2',
      identifier: [{ system: 'http://lakeview.example/mrn', value: 'MRN-004602' }],
      name: [{ use: 'official', family: 'Whitlock', given: ['Dana'] }],
      telecom: [{ system: 'phone', use: 'mobile', value: '937-555-0177' }],
      birthDate: '1981-11-02',
    },
  ],
  Observation: [
    {
      resourceType: 'Observation',
      id: 'obs-1',
      status: 'final',
      category: [
        { coding: [{ system: 'http://terminology.hl7.org/CodeSystem/observation-category', code: 'vital-signs' }] },
      ],
      code: { coding: [{ system: 'http://loinc.org', code: '85354-9', display: 'Blood pressure panel' }] },
      subject: { reference: 'Patient/pat-1' },
      effectiveDateTime: '2026-02-10T09:40:00-05:00',
      component: [
        {
          code: { coding: [{ system: 'http://loinc.org', code: '8480-6', display: 'Systolic blood pressure' }] },
          valueQuantity: { value: 148, unit: 'mmHg', system: 'http://unitsofmeasure.org', code: 'mm[Hg]' },
        },
        {
          code: { coding: [{ system: 'http://loinc.org', code: '8462-4', display: 'Diastolic blood pressure' }] },
          valueQuantity: { value: 92, unit: 'mmHg', system: 'http://unitsofmeasure.org', code: 'mm[Hg]' },
        },
      ],
    },
    {
      resourceType: 'Observation',
      id: 'obs-2',
      status: 'final',
      code: { coding: [{ system: 'http://loinc.org', code: '85354-9', display: 'Blood pressure panel' }] },
      subject: { reference: 'Patient/pat-2' },
      effectiveDateTime: '2026-03-02T14:15:00-05:00',
      component: [
        {
          code: { coding: [{ system: 'http://loinc.org', code: '8480-6' }] },
          valueQuantity: { value: 126, unit: 'mmHg', system: 'http://unitsofmeasure.org', code: 'mm[Hg]' },
        },
        {
          code: { coding: [{ system: 'http://loinc.org', code: '8462-4' }] },
          valueQuantity: { value: 78, unit: 'mmHg', system: 'http://unitsofmeasure.org', code: 'mm[Hg]' },
        },
      ],
    },
    {
      resourceType: 'Observation',
      id: 'obs-3',
      status: 'final',
      code: { coding: [{ system: 'http://loinc.org', code: '29463-7', display: 'Body weight' }] },
      subject: { reference: 'Patient/pat-1' },
      effectiveDateTime: '2026-02-10T09:38:00-05:00',
      valueQuantity: { value: 81.6, unit: 'kg', system: 'http://unitsofmeasure.org', code: 'kg' },
    },
  ],
  Condition: [
    {
      resourceType: 'Condition',
      id: 'cond-1',
      clinicalStatus: {
        coding: [{ system: 'http://terminology.hl7.org/CodeSystem/condition-clinical', code: 'active' }],
      },
      code: {
        coding: [
          { system: 'http://snomed.info/sct', code: '44054006', display: 'Diabetes mellitus type 2' },
          {
            system: 'http://hl7.org/fhir/sid/icd-10-cm',
            code: 'E11.65',
            display: 'Type 2 diabetes mellitus with hyperglycemia',
          },
        ],
        text: 'Type 2 diabetes',
      },
      subject: { reference: 'Patient/pat-1' },
      onsetDateTime: '2019-06-01',
    },
    {
      resourceType: 'Condition',
      id: 'cond-2',
      clinicalStatus: {
        coding: [{ system: 'http://terminology.hl7.org/CodeSystem/condition-clinical', code: 'active' }],
      },
      code: { coding: [{ system: 'http://snomed.info/sct', code: '38341003', display: 'Hypertensive disorder' }] },
      subject: { reference: 'Patient/pat-2' },
      onsetDateTime: '2022-11-15',
    },
    {
      resourceType: 'Condition',
      id: 'cond-3',
      clinicalStatus: {
        coding: [{ system: 'http://terminology.hl7.org/CodeSystem/condition-clinical', code: 'resolved' }],
      },
      code: {
        coding: [
          {
            system: 'http://hl7.org/fhir/sid/icd-10-cm',
            code: 'J06.9',
            display: 'Acute upper respiratory infection, unspecified',
          },
        ],
      },
      subject: { reference: 'Patient/pat-1' },
      onsetDateTime: '2025-12-28',
    },
  ],
};

/** Short labels for the record picker. */
export const LABELS: Record<string, string> = {
  'pat-1': 'full record',
  'pat-2': 'sparse record',
  'obs-1': 'blood pressure',
  'obs-2': 'blood pressure',
  'obs-3': 'body weight',
  'cond-1': 'two codings',
  'cond-2': 'SNOMED only',
  'cond-3': 'resolved',
};

/** The old system's patient numbers. Yours to build and maintain; no view can produce it. */
export const XWALK: readonly { fhir_id: string; pt_no: number }[] = [
  { fhir_id: 'pat-1', pt_no: 100417 },
  { fhir_id: 'pat-2', pt_no: 100602 },
];

export type ViewKey = 'patients' | 'patient_addresses' | 'blood_pressures' | 'diagnoses';

export interface ExampleView {
  key: ViewKey;
  /** Index into the page's four view colors. */
  color: 0 | 1 | 2 | 3;
  def: ViewDefinition;
  /** One plain sentence on what to notice. */
  aside: string;
}

export const VIEWS: readonly ExampleView[] = [
  {
    key: 'patients',
    color: 0,
    def: {
      resourceType: 'ViewDefinition',
      name: 'patients',
      status: 'active',
      resource: 'Patient',
      select: [
        {
          column: [
            { name: 'patient_id', path: 'getResourceKey()' },
            { name: 'mrn', path: "identifier.where(system = 'http://lakeview.example/mrn').value.first()" },
            { name: 'family_name', path: "name.where(use = 'official').family.first()" },
            { name: 'given_name', path: "name.where(use = 'official').given.first()" },
            { name: 'gender', path: 'gender' },
            { name: 'birth_date', path: 'birthDate' },
            { name: 'home_phone', path: "telecom.where(system = 'phone' and use = 'home').value.first()" },
            { name: 'email', path: "telecom.where(system = 'email').value.first()" },
          ],
        },
      ],
    },
    aside:
      'No `forEach`, so one resource makes exactly one row. Lists are handled by picking one item: the official name, the home phone.',
  },
  {
    key: 'patient_addresses',
    color: 1,
    def: {
      resourceType: 'ViewDefinition',
      name: 'patient_addresses',
      status: 'active',
      resource: 'Patient',
      select: [
        { column: [{ name: 'patient_id', path: 'getResourceKey()' }] },
        {
          forEach: 'address',
          column: [
            { name: 'addr_use', path: 'use' },
            { name: 'line1', path: 'line[0]' },
            { name: 'line2', path: 'line[1]' },
            { name: 'city', path: 'city' },
            { name: 'state', path: 'state' },
            { name: 'postal_code', path: 'postalCode' },
          ],
        },
      ],
    },
    aside:
      'Two sibling selects are paired up, so the patient id repeats beside each address. Switch the keyword and watch pat-2, who has no address.',
  },
  {
    key: 'blood_pressures',
    color: 2,
    def: {
      resourceType: 'ViewDefinition',
      name: 'blood_pressures',
      status: 'active',
      resource: 'Observation',
      where: [{ path: "code.coding.where(system = 'http://loinc.org' and code = '85354-9').exists()" }],
      select: [
        {
          column: [
            { name: 'observation_id', path: 'getResourceKey()' },
            { name: 'patient_id', path: 'subject.getReferenceKey(Patient)' },
            { name: 'effective', path: 'effective.ofType(dateTime)' },
            {
              name: 'systolic',
              path: "component.where(code.coding.where(code = '8480-6').exists()).value.ofType(Quantity).value.first()",
            },
            {
              name: 'diastolic',
              path: "component.where(code.coding.where(code = '8462-4').exists()).value.ofType(Quantity).value.first()",
            },
          ],
        },
      ],
    },
    aside:
      'One panel holds both readings as components. Each column picks its component by LOINC code, so two nested values become two columns of one row.',
  },
  {
    key: 'diagnoses',
    color: 3,
    def: {
      resourceType: 'ViewDefinition',
      name: 'diagnoses',
      status: 'active',
      resource: 'Condition',
      select: [
        {
          column: [
            { name: 'condition_id', path: 'getResourceKey()' },
            { name: 'patient_id', path: 'subject.getReferenceKey(Patient)' },
            { name: 'clinical_status', path: 'clinicalStatus.coding.code.first()' },
            { name: 'onset_date', path: 'onset.ofType(dateTime)' },
          ],
        },
        {
          forEach: 'code.coding',
          column: [
            { name: 'code_system', path: 'system' },
            { name: 'code', path: 'code' },
            { name: 'display', path: 'display' },
          ],
        },
      ],
    },
    aside:
      'A condition can carry several codings for the same diagnosis. `forEach` gives each coding its own row and leaves the choice of code system to SQL.',
  },
];

export type AddrKeyword = 'forEach' | 'forEachOrNull';

/** The view as the page shows it: patient_addresses follows the forEach / forEachOrNull switch. */
export function defFor(v: ExampleView, addr: AddrKeyword): ViewDefinition {
  if (v.key !== 'patient_addresses' || addr === 'forEach') return v.def;
  const d = structuredClone(v.def);
  const s = d.select[1];
  d.select[1] = { forEachOrNull: s.forEach, column: s.column };
  return d;
}

// The big picture: one patient, three simplified recipes, three tables. They are real views too,
// so the picture's tables are computed, not drawn.
export const PICTURE_PATIENT = 'pat-1';

/** pat-1 trimmed to what the picture follows: id, gender, birth date, the cities and the phones. */
export const PICTURE_RECORD: Resource = (() => {
  const full = DATA.Patient.find((p) => p.id === PICTURE_PATIENT)!;
  return {
    resourceType: 'Patient',
    id: full.id,
    gender: full['gender'],
    birthDate: full['birthDate'],
    address: (full['address'] as { city: string }[]).map((a) => ({ city: a.city })),
    telecom: (full['telecom'] as { system: string; value: string }[])
      .filter((t) => t.system === 'phone')
      .map((t) => ({ system: t.system, value: t.value })),
  };
})();

export const PICTURE_VIEWS: readonly ViewDefinition[] = [
  {
    resourceType: 'ViewDefinition',
    name: 'patients',
    status: 'active',
    resource: 'Patient',
    select: [
      {
        column: [
          { name: 'patient_id', path: 'getResourceKey()' },
          { name: 'gender', path: 'gender' },
          { name: 'birth_date', path: 'birthDate' },
        ],
      },
    ],
  },
  {
    resourceType: 'ViewDefinition',
    name: 'patient_addresses',
    status: 'active',
    resource: 'Patient',
    select: [
      { column: [{ name: 'patient_id', path: 'getResourceKey()' }] },
      { forEach: 'address', column: [{ name: 'city', path: 'city' }] },
    ],
  },
  {
    resourceType: 'ViewDefinition',
    name: 'patient_phones',
    status: 'active',
    resource: 'Patient',
    select: [
      { column: [{ name: 'patient_id', path: 'getResourceKey()' }] },
      { forEach: "telecom.where(system = 'phone')", column: [{ name: 'phone', path: 'value' }] },
    ],
  },
];
