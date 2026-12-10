// Chat tool groups (seq 683): the pure slice of the Settings → AI
// Connections surface for the in-app chat. The backend (ai_chat_tools.rs)
// already persists the enabled groups in chat-tools.json and the chat
// loop reads them live per turn; this module only decides which groups
// get a toggle at all.

import type { AiChatToolGroup } from "../native";

/** The groups whose toggle actually changes what the chat can do: a
 *  group whose every tool is already in the default set (Tier 1 reads
 *  and Tier 2 analysis runs, which the model always gets) adds nothing
 *  when enabled, so Settings hides it rather than showing a no-op
 *  toggle. */
export function chatGroupsAddingTools(
  groups: AiChatToolGroup[],
  defaultTools: string[],
): AiChatToolGroup[] {
  const always = new Set(defaultTools);
  return groups.filter((g) => g.tools.some((t) => !always.has(t)));
}
