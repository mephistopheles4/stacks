import cornerCredits from '../../rooms/reading-corner/credits.json';
import cornerInputs from '../../rooms/reading-corner/inputs.json';
import hallCredits from '../../rooms/scriptorium/credits.json';
import hallInputs from '../../rooms/scriptorium/inputs.json';
import { ROOMS, roomsListed } from '../shelf/room-mode.ts';
import { creditedRooms, roomsNamed, type RoomCreditFiles } from './credits.ts';

/** Every listed room's files. A room added to `ROOMS` without a line here does not typecheck. */
const FILES: Record<keyof typeof ROOMS, RoomCreditFiles> = {
  'reading-corner': { inputs: cornerInputs.inputs, credits: cornerCredits.credits },
  scriptorium: { inputs: hallInputs.inputs, credits: hallCredits.credits },
};

/** What the 3D credits list, room by room. */
export const ROOM_CREDITS = creditedRooms(roomsListed(), FILES);

/** The attribution notice's sentence about the rooms, up to its verb. */
export const ROOMS_ARE = roomsNamed(ROOM_CREDITS.map((room) => room.label));
