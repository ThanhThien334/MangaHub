import { DiscussionMessage, DiscussionRoom, User } from '../types/models';
import { mockAdapter } from './mockAdapter';

/**
 * DiscussionService — Simulated Browser Adapter.
 *
 * Prepared against typed room and message interfaces without assuming
 * unfinalized Go WebSocket wire contracts. All rooms and messages returned
 * by this adapter are explicitly marked source: 'simulated'.
 */
export class DiscussionService {
  public readonly isSimulated = true;

  public async listRooms(): Promise<DiscussionRoom[]> {
    return mockAdapter.listRooms();
  }

  public async listMessages(roomId: string): Promise<DiscussionMessage[]> {
    return mockAdapter.listMessages(roomId);
  }

  public async sendMessage(
    roomId: string,
    content: string,
    author: User | null,
    options?: { isSpoiler?: boolean; chapterRef?: number }
  ): Promise<DiscussionMessage> {
    return mockAdapter.postMessage(roomId, content, author, options);
  }
}

export const discussionService = new DiscussionService();
