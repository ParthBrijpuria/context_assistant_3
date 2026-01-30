import React from 'react';
import useStore from '../store';

export default function TopBar() {
    const { sidebar, toggleSidebar } = useStore();

    return (
        <div className="h-14 bg-black/60 backdrop-blur-xl border-b border-white/10 flex items-center justify-between px-4 fixed top-0 left-0 right-0 z-50">
            <div className="flex items-center gap-3">
                <button
                    onClick={toggleSidebar}
                    className="p-2 hover:bg-white/10 rounded-lg transition-colors text-white/60 hover:text-white"
                    title="Toggle Sidebar (Cmd+B)"
                >
                    {sidebar.is_open ? (
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                        </svg>
                    ) : (
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                        </svg>
                    )}
                </button>

                <div className="flex items-center gap-2">
                    <div className="w-6 h-6 bg-gradient-to-br from-blue-500 to-purple-600 rounded-lg" />
                    <span className="text-sm font-semibold">Context Assistant</span>
                </div>
            </div>

            <div className="flex items-center gap-2">
                <span className="text-xs text-white/40 uppercase tracking-wide">Cloudbrain Connected</span>
                <div className="w-2 h-2 bg-green-400 rounded-full animate-pulse" />
            </div>
        </div>
    );
}
