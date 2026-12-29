import type { Job } from './jobs';

export const QUESTIONS = ['What is left today?', 'What does error E1 mean?', 'Write a message to the next customer'];

/** A prepared answer in Markdown, made from the jobs on this phone. Nobody would call it an AI. */
export function answerTo(question: string, jobs: Job[]): string {
  const open = jobs.filter((job) => job.status !== 'done');
  const next = open.find((job) => job.status === 'planned') ?? open[0];
  if (/\be ?\d\b|error|code/i.test(question)) {
    return `**E1** means that the boiler sees *no flame*.\n\n1. Check that the gas is on.\n2. Clean the flame sensor.\n3. Start again:\n\n\`\`\`text\nHold RESET for 5 seconds\nWait until the display shows 00\n\`\`\`\n\nIf it comes back, change the sensor:\n\n| Part | Number |\n| --- | --- |\n| Flame sensor | S-020 |\n\n> Never open the burner while the gas is on.`;
  }
  if (/message|write|mail|text/i.test(question) && next) {
    return `Here is a message to **${next.customer}**:\n\n> Good morning, we will be with you today at about ${next.time} for this: ${next.title.toLowerCase()}. It takes about ${next.hours} hours. Please make sure that we can get in.\n\nTheir number is ${next.phone}.`;
  }
  if (/left|today|day|job|plan|next/i.test(question)) {
    if (!open.length) return 'Everything is done for today. 🎉';
    const rows = open.map((job) => `| ${job.time} | ${job.title} | ${job.steps.filter((step) => !step.done).length} |`).join('\n');
    return `You have **${open.length} ${open.length === 1 ? 'job' : 'jobs'}** left, about ${open.reduce((sum, job) => sum + job.hours, 0)} hours:\n\n| Time | Job | Steps left |\n| --- | --- | ---: |\n${rows}\n\nNext is **${next.customer}**, ${next.address}.${next.note ? ` Note: ${next.note}` : ''}`;
  }
  return 'This is a sample, so I only have a few prepared answers. Try one of these:\n\n- What is left today?\n- What does error E1 mean?\n- Write a message to the next customer';
}
