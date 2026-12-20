// PDPA self-check content. Business member: edit questions, actions, proof and priority here.
//
// Each question is answered yes/no. The answer that means "you have a gap" is `gapIf`
// (leave it out for a question that only decides whether to ask a follow-up).
// `rules` are PDPA rule ids from the API (GET /rules?doc=PDPA); the page shows their original text
// and, if the user also picks India, the DPDP rules each one is matched with.
// `askIf` shows a question only when another question got a given answer.

export type Priority = "High" | "Medium" | "Low";

export interface Question {
  id: string;
  duty: string;
  question: string;
  help?: string;
  gapIf?: "yes" | "no";
  askIf?: { id: string; answer: "yes" | "no" };
  rules: string[];
  gap: string;
  action: string;
  proof: string[];
  priority: Priority;
}

export const QUESTIONS: Question[] = [
  {
    id: "consent",
    duty: "Consent",
    question: "Do you ask for consent before collecting customers' personal data?",
    help: "For example, a checkbox on your signup or checkout form that links to your privacy notice.",
    gapIf: "no",
    rules: ["PDPA-S13", "PDPA-S14"],
    gap: "Personal data (such as emails at signup) is collected with no consent wording.",
    action: "Add a clear consent checkbox (not pre-ticked) and a link to your privacy notice on every form that collects personal data.",
    proof: ["Screenshot of the form", "Consent records"],
    priority: "High",
  },
  {
    id: "dpo",
    duty: "Accountability",
    question: "Have you appointed a Data Protection Officer (DPO)?",
    help: "Someone responsible for making sure your business follows the PDPA. It can be an existing staff member.",
    gapIf: "no",
    rules: ["PDPA-S11", "PDPA-S12"],
    gap: "No Data Protection Officer is named.",
    action: "Appoint a DPO and publish their business contact details (for example on your website's contact page).",
    proof: ["Appointment record", "Website contact page"],
    priority: "High",
  },
  {
    id: "breach",
    duty: "Data breach notification",
    question: "Do you have a written plan for handling a data breach?",
    help: "Who does what if customer data is leaked, and how you decide whether to tell the regulator and the people affected.",
    gapIf: "no",
    rules: ["PDPA-S26C", "PDPA-S26D"],
    gap: "There is no plan for handling a data breach.",
    action: "Write a breach response plan with roles, steps and deadlines for assessing and notifying a breach. Run a short drill.",
    proof: ["The written plan", "A drill record"],
    priority: "High",
  },
  {
    id: "retention",
    duty: "Retention limitation",
    question: "Do you delete personal data you no longer need?",
    help: "For example, old customer accounts or past orders kept beyond any business or legal need.",
    gapIf: "no",
    rules: ["PDPA-S25"],
    gap: "Old customer data is kept forever.",
    action: "Set a retention period for each kind of personal data and a routine to delete or anonymise it when the period ends.",
    proof: ["Retention policy", "Deletion logs"],
    priority: "Medium",
  },
  {
    id: "overseas",
    duty: "Transfer limitation",
    question: "Do you send or store personal data outside Singapore?",
    help: "This includes cloud storage, email tools or e-commerce platforms with servers overseas.",
    rules: [],
    gap: "",
    action: "",
    proof: [],
    priority: "Low",
  },
  {
    id: "overseas_safeguards",
    duty: "Transfer limitation",
    question: "Do your contracts with those overseas providers include data protection safeguards?",
    gapIf: "no",
    askIf: { id: "overseas", answer: "yes" },
    rules: ["PDPA-S26"],
    gap: "Data is stored on overseas servers with no safeguards.",
    action: "Check the provider's data protection measures and put them in the contract (or rely on their certified standards).",
    proof: ["Contract clause", "Provider assessment"],
    priority: "Medium",
  },
];

export const DISCLAIMER =
  "These suggestions are a starting point, not legal advice. Check the original PDPA text and talk to an adviser before relying on them.";
