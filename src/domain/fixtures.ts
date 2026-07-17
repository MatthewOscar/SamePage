import type {
  Accommodation,
  QuestionBlock,
  StudentProfile,
  Worksheet,
} from "./types";

type AccommodationOverrides = Partial<{
  simplified_language: number;
  chunked_directions: number;
  reduced_items: number;
  sentence_starters: "brief" | "guided";
  key_vocab_support: number;
  enlarged_format: { fontSizePt: number; lineHeight: number };
}>;

function accommodationSet(overrides: AccommodationOverrides): Accommodation[] {
  return [
    {
      id: "simplified_language",
      enabled: overrides.simplified_language !== undefined,
      params: { targetGrade: overrides.simplified_language ?? null },
    },
    {
      id: "chunked_directions",
      enabled: overrides.chunked_directions !== undefined,
      params: { maxWordsPerStep: overrides.chunked_directions ?? null },
    },
    {
      id: "reduced_items",
      enabled: overrides.reduced_items !== undefined,
      params: { targetItemCount: overrides.reduced_items ?? null },
    },
    {
      id: "sentence_starters",
      enabled: overrides.sentence_starters !== undefined,
      params: { style: overrides.sentence_starters ?? null },
    },
    {
      id: "key_vocab_support",
      enabled: overrides.key_vocab_support !== undefined,
      params: { maxTerms: overrides.key_vocab_support ?? null },
    },
    {
      id: "enlarged_format",
      enabled: overrides.enlarged_format !== undefined,
      params: {
        fontSizePt: overrides.enlarged_format?.fontSizePt ?? null,
        lineHeight: overrides.enlarged_format?.lineHeight ?? null,
      },
    },
  ];
}

export const DEMO_STUDENTS: StudentProfile[] = [
  {
    id: "student-alex",
    displayName: "Alex Morgan",
    gradeLevel: 4,
    accommodations: accommodationSet({
      enlarged_format: { fontSizePt: 16, lineHeight: 1.6 },
    }),
    notes: "Uses enlarged print; lesson content must remain unchanged.",
  },
  {
    id: "student-maya",
    displayName: "Maya Patel",
    gradeLevel: 4,
    accommodations: accommodationSet({ simplified_language: 3 }),
    notes: "Benefits from shorter sentences and familiar vocabulary.",
  },
  {
    id: "student-jordan",
    displayName: "Jordan Lee",
    gradeLevel: 4,
    accommodations: accommodationSet({
      chunked_directions: 10,
      sentence_starters: "guided",
    }),
    notes: "Works best with one direction at a time and a writing prompt.",
  },
  {
    id: "student-priya",
    displayName: "Priya Shah",
    gradeLevel: 4,
    accommodations: accommodationSet({ reduced_items: 6 }),
    notes: "Completes a representative six-item set for this lesson.",
  },
  {
    id: "student-mateo",
    displayName: "Mateo Garcia",
    gradeLevel: 4,
    accommodations: accommodationSet({
      simplified_language: 3,
      key_vocab_support: 6,
    }),
    notes: "Uses plain-language directions plus a focused vocabulary bank.",
  },
  {
    id: "student-zoe",
    displayName: "Zoe Williams",
    gradeLevel: 4,
    accommodations: accommodationSet({
      sentence_starters: "brief",
      key_vocab_support: 6,
    }),
    notes: "Benefits from concise response starters and key science terms.",
  },
];

export const FOOD_CHAIN_SOURCE_TEXT = `Food Chains: Energy in an Ecosystem
Grade: 4
Subject: Science

Passage:
A food chain shows how energy moves from one living thing to another. Most food chains begin with the Sun. Green plants use sunlight, water, and air to make their own food. Because plants make food, they are called producers.

Animals cannot make their own food. They are consumers. A grasshopper that eats grass is a primary consumer and an herbivore. A frog that eats the grasshopper is a secondary consumer. A hawk may eat the frog. Some consumers, such as bears, eat both plants and animals.

Decomposers such as fungi and bacteria break down dead plants and animals. They return nutrients to the soil, where plants can use them again. Every link matters. If one population changes, other parts of the food chain can change too.

Directions:
Read the passage. Answer all ten questions. Use complete sentences when a question asks you to explain.

Questions:
1. What does a food chain show?
2. Where does most of the energy in a food chain begin?
3. Why is a green plant called a producer?
4. In the chain grass → grasshopper → frog → hawk, which organism is the primary consumer?
5. What is the difference between an herbivore and an omnivore?
6. What role does the frog have in the example food chain?
7. Name two kinds of decomposers from the passage.
8. How do decomposers help producers?
9. Why does every link in a food chain matter?
10. Predict what might happen to the frog population if most grasshoppers disappeared. Explain your reasoning.`;

const FOOD_CHAIN_QUESTIONS: Array<{
  prompt: string;
  skillTags: string[];
}> = [
  {
    prompt: "What does a food chain show?",
    skillTags: ["food-chains", "reading-comprehension"],
  },
  {
    prompt: "Where does most of the energy in a food chain begin?",
    skillTags: ["energy-flow"],
  },
  {
    prompt: "Why is a green plant called a producer?",
    skillTags: ["producers", "explanation"],
  },
  {
    prompt:
      "In the chain grass → grasshopper → frog → hawk, which organism is the primary consumer?",
    skillTags: ["food-chains", "consumers"],
  },
  {
    prompt: "What is the difference between an herbivore and an omnivore?",
    skillTags: ["consumers", "comparison"],
  },
  {
    prompt: "What role does the frog have in the example food chain?",
    skillTags: ["food-chains", "consumers"],
  },
  {
    prompt: "Name two kinds of decomposers from the passage.",
    skillTags: ["decomposers", "reading-comprehension"],
  },
  {
    prompt: "How do decomposers help producers?",
    skillTags: ["decomposers", "producers", "explanation"],
  },
  {
    prompt: "Why does every link in a food chain matter?",
    skillTags: ["food-chains", "ecosystem-effects", "explanation"],
  },
  {
    prompt:
      "Predict what might happen to the frog population if most grasshoppers disappeared. Explain your reasoning.",
    skillTags: ["ecosystem-effects", "explanation"],
  },
];

const questionBlocks: QuestionBlock[] = FOOD_CHAIN_QUESTIONS.map(
  ({ prompt, skillTags }, index) => ({
    id: `worksheet-food-chains-q${String(index + 1).padStart(2, "0")}`,
    type: "question",
    skillTags,
    number: index + 1,
    prompt,
    responseType: "short_text",
    choices: null,
    starter: null,
  }),
);

export const FOOD_CHAIN_WORKSHEET: Worksheet = {
  id: "worksheet-food-chains",
  title: "Food Chains: Energy in an Ecosystem",
  gradeLevel: 4,
  subject: "Science",
  revision: 1,
  sourceHash: "2ea8a12cd44e4d45d4c3b885a55ba7ed5a08a04226712264c8ca64897406b69f",
  blocks: [
    {
      id: "worksheet-food-chains-heading",
      type: "heading",
      skillTags: ["food-chains"],
      level: 1,
      text: "Food Chains: Energy in an Ecosystem",
    },
    {
      id: "worksheet-food-chains-passage",
      type: "passage",
      skillTags: [
        "food-chains",
        "energy-flow",
        "producers",
        "consumers",
        "decomposers",
      ],
      title: null,
      text:
        "A food chain shows how energy moves from one living thing to another. Most food chains begin with the Sun. Green plants use sunlight, water, and air to make their own food. Because plants make food, they are called producers.\n\nAnimals cannot make their own food. They are consumers. A grasshopper that eats grass is a primary consumer and an herbivore. A frog that eats the grasshopper is a secondary consumer. A hawk may eat the frog. Some consumers, such as bears, eat both plants and animals.\n\nDecomposers such as fungi and bacteria break down dead plants and animals. They return nutrients to the soil, where plants can use them again. Every link matters. If one population changes, other parts of the food chain can change too.",
    },
    {
      id: "worksheet-food-chains-directions",
      type: "directions",
      skillTags: ["task-directions"],
      text: "Read the passage. Answer all ten questions. Use complete sentences when a question asks you to explain.",
      steps: [],
    },
    ...questionBlocks,
  ],
};

export const SAMPLE_SOURCE_TEXT = FOOD_CHAIN_SOURCE_TEXT;
export const SAMPLE_WORKSHEET_TEXT = FOOD_CHAIN_SOURCE_TEXT;
export const SAMPLE_WORKSHEET = FOOD_CHAIN_WORKSHEET;
export const demoStudents = DEMO_STUDENTS;
export const sampleWorksheet = SAMPLE_WORKSHEET;
