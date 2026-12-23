/**
 * An order the rules do not allow: no such ship, not enough cash, the city is closed to the house.
 * Every handler in sim/ refuses with one of these, carrying the sentence the screen shows.
 *
 * `processAction` catches a Refusal and returns the state it was given, the same object, as every
 * other game's engine does with an illegal action: the save hooks skip the write, and a server
 * running a match can tell a refused move from an accepted one by reference alone. `tryAction` hands
 * back the reason as well. Anything else thrown inside the engine is a bug, not a refusal, and is
 * never swallowed.
 */
export class Refusal extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'Refusal';
  }
}
