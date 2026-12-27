import type { Ball, DataStore, Match } from "./db.js";

const miBatters = [
  "Rohit Sharma", "Ishan Kishan", "Suryakumar Yadav", "Tilak Varma", "Hardik Pandya",
  "Tim David", "Romario Shepherd", "Piyush Chawla", "Gerald Coetzee", "Jasprit Bumrah", "Akash Madhwal",
];
const cskBatters = [
  "Ruturaj Gaikwad", "Rachin Ravindra", "Ajinkya Rahane", "Shivam Dube", "Ravindra Jadeja",
  "MS Dhoni", "Moeen Ali", "Deepak Chahar", "Tushar Deshpande", "Matheesha Pathirana", "Mukesh Choudhary",
];
const miBowlers = ["Jasprit Bumrah", "Hardik Pandya", "Piyush Chawla", "Gerald Coetzee", "Akash Madhwal"];
const cskBowlers = ["Deepak Chahar", "Matheesha Pathirana", "Ravindra Jadeja", "Tushar Deshpande", "Moeen Ali"];
const outcomes = [
  { runs: 0, wicket: false }, { runs: 1, wicket: false }, { runs: 1, wicket: false },
  { runs: 2, wicket: false }, { runs: 3, wicket: false }, { runs: 4, wicket: false },
  { runs: 4, wicket: false }, { runs: 6, wicket: false }, { runs: 0, wicket: true },
];

export function inningsSummary(match: Match, balls: Ball[]): string[] | null {
  const summarizedInnings = match.status === "completed"
    ? balls.filter((ball) => ball.innings === 2)
    : match.innings === 2 ? balls.filter((ball) => ball.innings === 1) : [];
  if (!summarizedInnings.length) return null;
  const runs = summarizedInnings.reduce((total, ball) => total + ball.runs, 0);
  const wickets = summarizedInnings.filter((ball) => ball.wicket).length;
  const fours = summarizedInnings.filter((ball) => ball.runs === 4).length;
  const sixes = summarizedInnings.filter((ball) => ball.runs === 6).length;
  return [
    `${summarizedInnings[0].innings === 1 ? match.homeCode : match.awayCode} finished on ${runs}/${wickets} in ${summarizedInnings.length} balls.`,
    `The innings featured ${fours} fours and ${sixes} sixes, with wickets falling at key moments.`,
    match.status === "completed"
      ? `${match.winner ?? "The result is a tie"} finished the match.`
      : match.innings === 2
      ? `${match.awayCode} need ${match.target ?? runs + 1} to win; the chase is now underway.`
      : `${match.winner ?? match.homeCode} completed the chase and won the match.`,
  ];
}

export async function simulateBall(store: DataStore): Promise<Ball | null> {
  const match = await store.getMatch("demo");
  if (!match || match.status === "completed") return null;
  const batters = match.innings === 1 ? miBatters : cskBatters;
  const bowlers = match.innings === 1 ? cskBowlers : miBowlers;
  const outcomeIndex = (match.legalBalls * 7 + match.wickets * 3 + match.innings * 5) % outcomes.length;
  const outcome = outcomes[outcomeIndex];
  const batterIndex = Math.min(match.wickets, batters.length - 1);
  const batter = batters[batterIndex];
  const bowler = bowlers[Math.floor(match.legalBalls / 6) % bowlers.length];
  const description = outcome.wicket
    ? `${batter} is out, caught in the deep!`
    : outcome.runs === 0
      ? `${bowler} beats the bat; dot ball.`
      : `${batter} works ${outcome.runs === 1 ? "a single" : `${outcome.runs} runs`} off ${bowler}.`;
  return store.appendBall("demo", {
    innings: match.innings,
    batter,
    bowler,
    runs: outcome.runs,
    wicket: outcome.wicket,
    commentary: description,
  });
}

export function startSimulator(
  store: DataStore,
  onBall: (ball: Ball) => void,
): () => void {
  let active = false;
  const timer = setInterval(async () => {
    if (active) return;
    active = true;
    try {
      const ball = await simulateBall(store);
      if (ball) onBall(ball);
    } catch (error) {
      console.error("Simulator tick failed", error);
    } finally {
      active = false;
    }
  }, 3000);
  timer.unref();
  return () => clearInterval(timer);
}
