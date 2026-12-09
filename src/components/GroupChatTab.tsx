import { useState } from 'react';
import { BarChart2, CheckCheck, ChevronRight, Plus, Send } from 'lucide-react';
import { toast } from 'sonner';
import { useSplitlyStore } from '../store/useSplitlyStore';
import type { Group } from '../types/splitly';
import { formatInr } from '../utils/math';
import { CategoryIcon, MemberAvatar } from './CategoryIcon';

interface Props {
  group: Group;
  onSelectExpense: (expenseId: string) => void;
  onQuickAddExpense: () => void;
}

export function GroupChatTab({ group, onSelectExpense, onQuickAddExpense }: Props) {
  const {
    currentUserId,
    members,
    messages,
    expenses,
    sendChatMessage,
    createChatPoll,
    votePoll,
    toggleMessageReaction,
  } = useSplitlyStore();

  const [draft, setDraft] = useState('');
  const [pollOpen, setPollOpen] = useState(false);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOpt1, setPollOpt1] = useState('');
  const [pollOpt2, setPollOpt2] = useState('');

  const groupMessages = messages.filter((m) => m.groupId === group.id);
  const memberById = (id: string) => members.find((m) => m.id === id);

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) return;
    sendChatMessage(group.id, draft);
    setDraft('');
  };

  const handleCreatePoll = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pollQuestion.trim() || !pollOpt1.trim() || !pollOpt2.trim()) {
      toast.error('Enter a poll question and at least 2 options');
      return;
    }
    createChatPoll(group.id, pollQuestion, [pollOpt1, pollOpt2]);
    setPollQuestion('');
    setPollOpt1('');
    setPollOpt2('');
    setPollOpen(false);
    toast.success('Live poll posted to group chat');
  };

  const formatTime = (iso: string) => {
    const d = new Date(iso);
    return d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
  };

  return (
    <div className="bg-white rounded-2xl border border-[#E5ECE8] flex flex-col h-[540px] overflow-hidden">
      {/* Chat Header */}
      <div className="px-4 py-3 border-b border-[#EFF4F1] flex items-center justify-between bg-[#FAFDFB]">
        <div>
          <div className="text-sm font-bold text-[#111827]">
            {group.name} {group.emoji} Chat
          </div>
          <div className="text-xs text-[#5C6670]">
            Discuss expenses, react, and vote on live group polls
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setPollOpen((v) => !v)}
            className="px-3 py-1.5 rounded-lg bg-[#EAF8F0] hover:bg-[#D7F3E3] text-[#0B7B44] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <BarChart2 className="w-3.5 h-3.5" /> New Poll
          </button>
          <button
            onClick={onQuickAddExpense}
            className="px-3 py-1.5 rounded-lg bg-[#0F9D58] hover:bg-[#0C7E46] text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Share Split
          </button>
        </div>
      </div>

      {/* Inline Poll Creator */}
      {pollOpen && (
        <form
          onSubmit={handleCreatePoll}
          className="p-3.5 bg-[#F4FAF6] border-b border-[#DCECE2] grid grid-cols-1 sm:grid-cols-4 gap-2"
        >
          <input
            value={pollQuestion}
            onChange={(e) => setPollQuestion(e.target.value)}
            placeholder="Poll question (e.g. Dinner spot?)"
            className="sm:col-span-2 px-3 py-2 rounded-lg border border-[#D4E3DA] bg-white text-xs outline-none focus:border-[#0F9D58]"
          />
          <input
            value={pollOpt1}
            onChange={(e) => setPollOpt1(e.target.value)}
            placeholder="Option 1"
            className="px-3 py-2 rounded-lg border border-[#D4E3DA] bg-white text-xs outline-none focus:border-[#0F9D58]"
          />
          <div className="flex gap-2">
            <input
              value={pollOpt2}
              onChange={(e) => setPollOpt2(e.target.value)}
              placeholder="Option 2"
              className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-[#D4E3DA] bg-white text-xs outline-none focus:border-[#0F9D58]"
            />
            <button
              type="submit"
              className="px-3 py-2 rounded-lg bg-[#0F9D58] text-white text-xs font-semibold cursor-pointer shrink-0"
            >
              Post
            </button>
          </div>
        </form>
      )}

      {/* Messages Feed */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-[#F9FBFA]">
        {groupMessages.map((msg) => {
          const isMe = msg.senderId === currentUserId;
          const sender = memberById(msg.senderId);
          const linkedExpense = msg.expenseId
            ? expenses.find((e) => e.id === msg.expenseId && !e.deleted)
            : undefined;

          return (
            <div
              key={msg.id}
              className={`flex items-end gap-2.5 ${isMe ? 'justify-end' : 'justify-start'}`}
            >
              {!isMe && <MemberAvatar member={sender} size="sm" />}

              <div className={`max-w-[82%] sm:max-w-[70%] space-y-1 ${isMe ? 'items-end flex flex-col' : ''}`}>
                {!isMe && (
                  <div className="text-[11px] font-semibold text-[#5C6670] px-1">
                    {sender?.name} <span className="font-normal text-[#9CA3AF] ml-1">{formatTime(msg.createdAt)}</span>
                  </div>
                )}

                {/* Text Bubble */}
                {msg.text && (
                  <div
                    className={`px-3.5 py-2.5 rounded-2xl text-sm shadow-2xs ${
                      isMe
                        ? 'bg-[#D6F5E3] text-[#0B3D24] rounded-br-sm'
                        : 'bg-white border border-[#E5ECE8] text-[#111827] rounded-bl-sm'
                    }`}
                  >
                    <div className="flex items-end gap-2">
                      <span>{msg.text}</span>
                      {isMe && <CheckCheck className="w-3.5 h-3.5 text-[#0F9D58] shrink-0 mb-0.5" />}
                    </div>
                  </div>
                )}

                {/* Inline Shared Expense Card (Template Screen 3) */}
                {linkedExpense && (
                  <div className="bg-white rounded-2xl border border-[#DCE6E0] p-3 shadow-xs w-72">
                    <button
                      onClick={() => onSelectExpense(linkedExpense.id)}
                      className="w-full flex items-center justify-between gap-2.5 text-left cursor-pointer group"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <CategoryIcon category={linkedExpense.category} size="sm" />
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-[#111827] truncate group-hover:text-[#0F9D58]">
                            {linkedExpense.title} · {formatInr(linkedExpense.amountInr)}
                          </div>
                          <div className="text-xs text-[#5C6670]">
                            Split {linkedExpense.splits.length} ways · {linkedExpense.splitMode}
                          </div>
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-[#9CA3AF] shrink-0" />
                    </button>

                    {/* Emoji Reactions */}
                    <div className="mt-2.5 pt-2 border-t border-[#F1F5F3] flex items-center gap-1.5 flex-wrap">
                      {['👍', '❤️', '🔥'].map((emoji) => {
                        const existing = msg.reactions.find((r) => r.emoji === emoji);
                        const active = existing?.memberIds.includes(currentUserId);
                        return (
                          <button
                            key={emoji}
                            onClick={() => toggleMessageReaction(msg.id, emoji)}
                            className={`px-2 py-0.5 rounded-full text-xs border transition-colors cursor-pointer ${
                              active
                                ? 'bg-[#EAF8F0] border-[#0F9D58] text-[#0B7B44] font-semibold'
                                : 'bg-[#F8FAF9] border-[#E5ECE8] text-[#5C6670] hover:bg-[#EFF5F1]'
                            }`}
                          >
                            {emoji} {existing?.memberIds.length || ''}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Interactive Live Poll Card (Template Screen 3) */}
                {msg.poll && (
                  <div className="bg-white rounded-2xl border border-[#DCE6E0] p-3.5 shadow-xs w-72 sm:w-80 space-y-2.5">
                    <div className="flex items-center gap-1.5 text-sm font-bold text-[#111827]">
                      <BarChart2 className="w-4 h-4 text-[#0F9D58]" />
                      {msg.poll.question}
                    </div>
                    {(() => {
                      const totalVotes = msg.poll.options.reduce((s, o) => s + o.voterIds.length, 0);
                      return (
                        <>
                          <div className="space-y-2">
                            {msg.poll.options.map((opt) => {
                              const pct =
                                totalVotes > 0 ? Math.round((opt.voterIds.length / totalVotes) * 100) : 0;
                              const myVote = opt.voterIds.includes(currentUserId);
                              return (
                                <button
                                  key={opt.id}
                                  onClick={() => votePoll(msg.id, opt.id)}
                                  className={`w-full text-left p-2 rounded-xl border transition-all cursor-pointer ${
                                    myVote
                                      ? 'border-[#0F9D58] bg-[#F2FBF6]'
                                      : 'border-[#E5ECE8] hover:border-[#B6DAC5]'
                                  }`}
                                >
                                  <div className="flex justify-between text-xs font-semibold mb-1">
                                    <span className="text-[#111827]">{opt.label}</span>
                                    <span className="text-[#0B7B44] tabular-nums">{pct}%</span>
                                  </div>
                                  <div className="h-2 rounded-full bg-[#E9F1EC] overflow-hidden">
                                    <div
                                      className="h-full bg-[#0F9D58] rounded-full transition-all duration-300"
                                      style={{ width: `${pct}%` }}
                                    />
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                          <div className="text-[11px] text-[#6B7280] flex justify-between">
                            <span>{totalVotes} vote{totalVotes === 1 ? '' : 's'} · Tap to vote</span>
                            <span>{msg.poll.endsInLabel}</span>
                          </div>
                        </>
                      );
                    })()}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Message Composer */}
      <form
        onSubmit={handleSend}
        className="p-3 border-t border-[#E5ECE8] bg-white flex items-center gap-2"
      >
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Type a message..."
          className="flex-1 px-4 py-2.5 rounded-full bg-[#F4F7F5] border border-[#E5ECE8] text-sm outline-none focus:border-[#0F9D58] focus:bg-white"
        />
        <button
          type="submit"
          aria-label="Send message"
          className="w-10 h-10 rounded-full bg-[#0F9D58] hover:bg-[#0C7E46] text-white flex items-center justify-center shrink-0 cursor-pointer transition-colors"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
}
