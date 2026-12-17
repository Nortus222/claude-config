import { RETIRED, retiredMessage } from '../bin/commands.mjs';
import { retireAgentService } from './retired-agent.ts';

type Command = { run: (args: string[]) => Promise<number> };

// Routes a verb to src/commands/<verb>.ts. A command that writes state takes the apply lock
// itself, through @nortuscc/machine's executor.
export async function main([verb, ...args]: string[]): Promise<number> {
  retireAgentService(verb === 'agent' && args[0] === 'run');
  if (verb !== undefined && RETIRED.includes(verb)) {
    console.error(retiredMessage(verb));
    return 2;
  }
  const module: Command = await import(`./commands/${verb}.ts`);
  return module.run(args);
}
