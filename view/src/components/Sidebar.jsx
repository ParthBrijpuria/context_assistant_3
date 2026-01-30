import React, { useState, useRef, useEffect } from 'react';
import useStore from '../store';

export default function Sidebar() {
    const { sidebar, chat, addMessage, setThinking } = useStore();
    const [input, setInput] = useState('');
    const inputRef = useRef(null);
    const historyRef = useRef(null);

    // Auto-scroll to bottom
    useEffect(() => {
        if (historyRef.current) {
            historyRef.current.scrollTop = historyRef.current.scrollHeight;
        }
    }, [chat.messages]);

    // Cmd/Ctrl + K: Focus input
    useEffect(() => {
        const handleKeyboard = (e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
                e.preventDefault();
                inputRef.current?.focus();
            }
        };
        window.addEventListener('keydown', handleKeyboard);
        return () => window.removeEventListener('keydown', handleKeyboard);
    }, []);

    const handleSend = () => {
        if (!input.trim() || chat.is_thinking) return;

        const message = input.trim();
        setInput('');

        // Add user message to UI
        addMessage({ role: 'user', content: message, timestamp: Date.now() });
        setThinking(true);

        // Send to backend
        window.electronAPI.sendChat(message);
    };

    const handleKeyPress = (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            handleSend();
        }
    };

    return (
        <div className={`
      fixed left-0 top-14 bottom-0 w-80
      bg-black/60 backdrop-blur-2xl border-r border-white/10
      transition-transform duration-300 ease-out z-40
      ${sidebar.is_open ? 'translate-x-0' : '-translate-x-full'}
      flex flex-col
    `}>
            {/* Chat History */}
            <div ref={historyRef} className="flex-1 overflow-y-auto p-4 space-y-3">
                {chat.messages.length === 0 ? (
                    <div className="flex items-center justify-center h-full text-center">
                        <div>
                            <div className="w-12 h-12 mx-auto mb-3 bg-gradient-to-br from-blue-500 to-purple-600 rounded-xl flex items-center justify-center">
                                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" />
                                </svg>
                            </div>
                            <p className="text-white/60 text-sm">Start a conversation</p>
                            <p className="text-white/30 text-xs mt-1">Ask me anything</p>
                        </div>
                    </div>
                ) : (
                    chat.messages.map((msg, idx) => (
                        <div key={idx} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                            <div className={`
                max-w-[85%] px-3 py-2 rounded-lg
                ${msg.role === 'user'
                                    ? 'bg-blue-600 text-white'
                                    : 'glassmorphism text-white/90'
                                }
              `}>
                                <p className="text-sm whitespace-pre-wrap">{msg.content}</p>
                            </div>
                        </div>
                    ))
                )}

                {chat.is_thinking && (
                    <div className="flex justify-start">
                        <div className="glassmorphism px-3 py-2 rounded-lg">
                            <div className="flex items-center gap-2">
                                <div className="flex gap-1">
                                    <div className="w-2 h-2 bg-white/60 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                                    <div className="w-2 h-2 bg-white/60 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                                    <div className="w-2 h-2 bg-white/60 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
                                </div>
                                <span className="text-xs text-white/60">Thinking...</span>
                            </div>
                        </div>
                    </div>
                )}
            </div>

            {/* Input Area */}
            <div className="p-4 border-t border-white/10">
                <div className="flex gap-2">
                    <input
                        ref={inputRef}
                        type="text"
                        value={input}
                        onChange={(e) => setInput(e.target.value)}
                        onKeyPress={handleKeyPress}
                        placeholder="Ask me anything... (Cmd+K)"
                        disabled={chat.is_thinking}
                        className="flex-1 bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm
                     placeholder-white/30 focus:outline-none focus:border-white/30
                     disabled:opacity-50 disabled:cursor-not-allowed transition"
                    />
                    <button
                        onClick={handleSend}
                        disabled={!input.trim() || chat.is_thinking}
                        className="px-4 py-2 bg-blue-600 hover:bg-blue-700 rounded-lg
                     disabled:opacity-50 disabled:cursor-not-allowed transition"
                    >
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
                        </svg>
                    </button>
                </div>
            </div>
        </div>
    );
}
