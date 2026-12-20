// GreenNest demo story. Business member: edit the wording here; the page reads it.
// `moves` must use document ids the API has (GET /documents): FFFM-A, FF-B, IM, PDPA, DPDP.

export const GREENNEST = {
  name: "GreenNest",
  tagline: "A Singapore furniture and mattress brand that sells online, now expanding.",
  intro:
    "GreenNest already follows Singapore's PDPA. Its online store now takes orders from India, so it must also follow India's DPDP Act. And it wants to sell to Australian offices and government buyers, so it is going for GECA certification: it meets Level B today and wants Level A.",
  moves: [
    {
      from: "PDPA",
      to: "DPDP",
      title: "Privacy: Singapore → India",
      why: "Customer data from Indian orders now falls under the DPDP Act.",
    },
    {
      from: "FF-B",
      to: "FFFM-A",
      title: "Ecolabel: GECA Level B → Level A",
      why: "Australian government buyers prefer Level A certified furniture.",
    },
  ],
  outro:
    "Two kinds of rules, never matched against each other, meeting in one company's to-do list: what to do and what proof to prepare.",
};
