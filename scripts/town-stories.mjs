// Explore the scheduled cast without spending a slot or changing a save.
import { readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { stdin, stdout } from 'node:process';
import { getLocationOccupants, loadTown } from '../src/town/index.mjs';

const town = loadTown();
const cast = JSON.parse(readFileSync(new URL('../data/extended-cast.json', import.meta.url), 'utf8'));
const profiles = new Map(cast.characters.map(profile => [profile.id, profile]));
const lines = createInterface({ input: stdin, output: stdout });
const answers = lines[Symbol.asyncIterator]();

async function pick(prompt, options) {
  console.log('\n' + prompt);
  options.forEach((label, i) => console.log(`  ${i + 1}. ${label}`));
  while (true) {
    stdout.write('Choose a number or Q to leave > ');
    const { done, value } = await answers.next();
    if (done || value.trim().toLowerCase() === 'q') return -1;
    const index = Number(value) - 1;
    if (Number.isInteger(index) && index >= 0 && index < options.length) return index;
  }
}

try {
  visits: while (true) {
    const time = await pick('Bramblewick • When will you visit?', town.slots);
    if (time < 0) break;
    const state = { calendar: { slot: town.slots[time] } };
    const people = town.locations.flatMap(venue =>
      getLocationOccupants(town, venue.id, state).map(({ npcId }) => ({
        venue, npc: town.npcsById.get(npcId),
      }))
    );
    const selected = await pick('Who will you visit?', people.map(({ venue, npc }) =>
      `${venue.name} — ${npc.name}, ${npc.title}`));
    if (selected < 0) break;
    const { npc } = people[selected];
    const { title, opening, backstory, choices } = npc.story;
    console.log(`\n${title} • ${npc.name}, ${npc.age} • ${npc.romanceEligible ? 'Single' : 'Friendship'}\n\n${opening}\n\n${backstory}`);
    const remaining = [...choices];
    const profile = profiles.get(npc.id);
    if (profile) {
      remaining.push({ ask: 'Read the backstory', reply: profile.backstory });
    }
    const arc = [...(profile?.storyArc ?? [])];
    while (remaining.length || arc.length) {
      const options = remaining.map(c => c.ask);
      if (arc.length) options.push(`Follow the story • ${arc[0].title}`);
      const question = await pick('Ask a question', [...options, 'Return to town']);
      if (question < 0) break visits;
      if (question === options.length) break;
      if (question === remaining.length) {
        const beat = arc.shift();
        console.log(`\n${beat.title}\n${beat.summary}`);
        if (!arc.length) console.log('\n' + profile.moralTension);
        continue;
      }
      console.log('\n' + remaining.splice(question, 1)[0].reply);
    }
  }
} finally {
  lines.close();
}
