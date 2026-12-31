# Siplash prompt pack

The game catalog in `data/prompts.json` contains 300 original prompts: 100 for each tier.
The 60 starter prompts below are preserved in that catalog; the rest expand the pool
without changing the game's three-round flow.

## Prompt contract

```ts
interface Prompt {
  id: string    // unique, lowercase
  tier: 1 | 2 | 3
  text: string  // exactly one "{blank}" token
}
```

Rules enforced by tests:

- exactly 100 prompts per tier;
- unique IDs;
- no duplicate prompt text;
- exactly one `{blank}` per prompt;
- at least one non-whitespace character outside the token;
- tier 1 is the Warm-Up round, tier 2 is Spicy, tier 3 is No Filter;
- a round selects only from that round's tier.

## Authoring guidance

Good Siplash prompts:

- are one sentence, quick to parse, and open to several funny directions;
- make the blank a natural phrase, not a forced single word;
- invite absurd specificity ("the worst thing to find" / "the real reason" / "nothing
  ruins X faster than");
- are spicy without being cruel;
- work with all genders, body types, ages, and backgrounds. The joke should be about the
  situation, not a protected group;
- avoid real people, local in-jokes, brand names, and politics;
- avoid prompts that only work if the player shares the author's specific cultural
  reference.

Do not write prompts about:

- minors in sexual or harmful situations;
- sexual violence, sexual harassment, or explicit sexual acts;
- suicide, self-harm, or eating disorders;
- instructions for violence, weapons, or illegal acts;
- abuse of animals;
- protected characteristics or stereotypes;
- alcohol poisoning or encouraging dangerous drinking;
- real public figures.

Mild cringe, awkward social situations, food crimes, bad dates, terrible bosses, and
absurd hypotheticals are the sweet spot. Player answers are unmoderated in v1; the prompt
bank is the only content the product controls.

## The 60 starter prompts

These original starter prompts remain part of the catalog:
```json
[
  {
    "id": "w01",
    "tier": 1,
    "text": "The worst thing to discover in your hotel room is {blank}."
  },
  {
    "id": "w02",
    "tier": 1,
    "text": "My new personal fitness plan is {blank}."
  },
  {
    "id": "w03",
    "tier": 1,
    "text": "Nothing ruins a wedding faster than {blank}."
  },
  {
    "id": "w04",
    "tier": 1,
    "text": "The real reason I was late to work is {blank}."
  },
  {
    "id": "w05",
    "tier": 1,
    "text": "The weirdest thing to find in the fridge is {blank}."
  },
  {
    "id": "w06",
    "tier": 1,
    "text": "My ideal night in involves {blank}."
  },
  {
    "id": "w07",
    "tier": 1,
    "text": "The dumbest thing I believed as a kid was {blank}."
  },
  {
    "id": "w08",
    "tier": 1,
    "text": "The most useless superpower would be {blank}."
  },
  {
    "id": "w09",
    "tier": 1,
    "text": "The worst advice I've ever received was {blank}."
  },
  {
    "id": "w10",
    "tier": 1,
    "text": "I knew the blind date was going badly when {blank}."
  },
  {
    "id": "w11",
    "tier": 1,
    "text": "The best thing about being an adult is {blank}."
  },
  {
    "id": "w12",
    "tier": 1,
    "text": "My dream job is getting paid to {blank}."
  },
  {
    "id": "w13",
    "tier": 1,
    "text": "The family reunion got weird when {blank}."
  },
  {
    "id": "w14",
    "tier": 1,
    "text": "The worst thing to bring to a potluck is {blank}."
  },
  {
    "id": "w15",
    "tier": 1,
    "text": "The most suspicious thing to pack for a trip is {blank}."
  },
  {
    "id": "w16",
    "tier": 1,
    "text": "I should never be trusted with {blank}."
  },
  {
    "id": "w17",
    "tier": 1,
    "text": "The least romantic thing to say during a proposal is {blank}."
  },
  {
    "id": "w18",
    "tier": 1,
    "text": "The best thing to say after accidentally liking an ex's old photo is {blank}."
  },
  {
    "id": "w19",
    "tier": 1,
    "text": "My browser history should probably be titled {blank}."
  },
  {
    "id": "w20",
    "tier": 1,
    "text": "The most cursed pizza topping is {blank}."
  },
  {
    "id": "s01",
    "tier": 2,
    "text": "The worst thing to hear during surgery is {blank}."
  },
  {
    "id": "s02",
    "tier": 2,
    "text": "The scariest thing to find in your takeout is {blank}."
  },
  {
    "id": "s03",
    "tier": 2,
    "text": "The worst thing to say to a police officer is {blank}."
  },
  {
    "id": "s04",
    "tier": 2,
    "text": "I got banned from the group chat for {blank}."
  },
  {
    "id": "s05",
    "tier": 2,
    "text": "The last thing you want to hear from a new roommate is {blank}."
  },
  {
    "id": "s06",
    "tier": 2,
    "text": "The worst thing to whisper in a quiet elevator is {blank}."
  },
  {
    "id": "s07",
    "tier": 2,
    "text": "The secret ingredient in my famous chili is {blank}."
  },
  {
    "id": "s08",
    "tier": 2,
    "text": "The worst thing to hear from your dentist is {blank}."
  },
  {
    "id": "s09",
    "tier": 2,
    "text": "The weirdest thing my dog has ever eaten is {blank}."
  },
  {
    "id": "s10",
    "tier": 2,
    "text": "The most ominous thing to hear from your boss is {blank}."
  },
  {
    "id": "s11",
    "tier": 2,
    "text": "The worst thing to bring to a job interview is {blank}."
  },
  {
    "id": "s12",
    "tier": 2,
    "text": "The worst part of being famous would be {blank}."
  },
  {
    "id": "s13",
    "tier": 2,
    "text": "The first thing I'd do if I became invisible is {blank}."
  },
  {
    "id": "s14",
    "tier": 2,
    "text": "I quit my job because {blank}."
  },
  {
    "id": "s15",
    "tier": 2,
    "text": "My therapist says I need to stop {blank}."
  },
  {
    "id": "s16",
    "tier": 2,
    "text": "The most awkward thing to bring to a funeral is {blank}."
  },
  {
    "id": "s17",
    "tier": 2,
    "text": "The worst thing to see in a hospital gift shop is {blank}."
  },
  {
    "id": "s18",
    "tier": 2,
    "text": "The best thing to bring on a first date is {blank}."
  },
  {
    "id": "s19",
    "tier": 2,
    "text": "The weirdest thing to keep in your glove compartment is {blank}."
  },
  {
    "id": "s20",
    "tier": 2,
    "text": "The scariest thing to hear your pilot say is {blank}."
  },
  {
    "id": "n01",
    "tier": 3,
    "text": "The worst thing to find at the bottom of a shot glass is {blank}."
  },
  {
    "id": "n02",
    "tier": 3,
    "text": "My autobiography would be called {blank}."
  },
  {
    "id": "n03",
    "tier": 3,
    "text": "The first thing I'd do as president is {blank}."
  },
  {
    "id": "n04",
    "tier": 3,
    "text": "The only thing I'd fight a raccoon for is {blank}."
  },
  {
    "id": "n05",
    "tier": 3,
    "text": "The most chaotic thing to do during a group photo is {blank}."
  },
  {
    "id": "n06",
    "tier": 3,
    "text": "The new must-have dating app lets you swipe on {blank}."
  },
  {
    "id": "n07",
    "tier": 3,
    "text": "If I could only eat one thing forever, it would be {blank}."
  },
  {
    "id": "n08",
    "tier": 3,
    "text": "The worst thing to hear from a new step-parent is {blank}."
  },
  {
    "id": "n09",
    "tier": 3,
    "text": "My last words will be {blank}."
  },
  {
    "id": "n10",
    "tier": 3,
    "text": "The worst thing to find in your mac and cheese is {blank}."
  },
  {
    "id": "n11",
    "tier": 3,
    "text": "The one thing I refuse to do for money is {blank}."
  },
  {
    "id": "n12",
    "tier": 3,
    "text": "The most unhinged thing to do at a wedding is {blank}."
  },
  {
    "id": "n13",
    "tier": 3,
    "text": "The worst possible place to lose your pants is {blank}."
  },
  {
    "id": "n14",
    "tier": 3,
    "text": "If I had a time machine, I'd go back and {blank}."
  },
  {
    "id": "n15",
    "tier": 3,
    "text": "The most cursed thing to put on a birthday cake is {blank}."
  },
  {
    "id": "n16",
    "tier": 3,
    "text": "The most dramatic thing to do at a job interview is {blank}."
  },
  {
    "id": "n17",
    "tier": 3,
    "text": "The worst thing to tell a doctor is {blank}."
  },
  {
    "id": "n18",
    "tier": 3,
    "text": "The weirdest thing to find in your wallet is {blank}."
  },
  {
    "id": "n19",
    "tier": 3,
    "text": "The least helpful thing to say to someone crying is {blank}."
  },
  {
    "id": "n20",
    "tier": 3,
    "text": "The worst thing to realize during a haircut is {blank}."
  }
]
```

## Runtime rendering

- Render `{blank}` as a styled blank, never as literal text.
- The answer is shown in its own card. You may also show a preview sentence, but the
  canonical voting UI is prompt + Answer A + Answer B.
- Keep modal/typographic styling out of the prompt string itself.
- Prompt text is trusted repo content; player answers and names are untrusted text.
