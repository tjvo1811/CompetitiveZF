import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Trash2Icon, Share2Icon, MousePointerIcon } from './IconComponents';

export interface ContextMenuAction {
    id: string;
    label: string;
    icon: React.FC<{ className?: string }>;
    onClick: () => void;
    danger?: boolean;
}

interface ContextMenuProps {
    isOpen: boolean;
    position: { x: number; y: number };
    onClose: () => void;
    actions: ContextMenuAction[];
}

const ContextMenu: React.FC<ContextMenuProps> = ({
    isOpen,
    position,
    onClose,
    actions,
}) => {
    const menuRef = useRef<HTMLDivElement>(null);
    const [menuPosition, setMenuPosition] = useState(position);

    useLayoutEffect(() => {
        const menu = menuRef.current;
        if (!isOpen || !menu) return;

        const margin = 8;
        setMenuPosition({
            x: Math.max(margin, Math.min(position.x, document.documentElement.clientWidth - menu.offsetWidth - margin)),
            y: Math.max(margin, Math.min(position.y, window.innerHeight - menu.offsetHeight - margin)),
        });
    }, [isOpen, position.x, position.y, actions]);

    // Close on click outside
    useEffect(() => {
        const handleClickOutside = (e: MouseEvent) => {
            if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
                onClose();
            }
        };

        const handleEscape = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                onClose();
            }
        };

        const handleScroll = (e: Event) => {
            if (!(e.target instanceof Node) || !menuRef.current?.contains(e.target)) onClose();
        };

        if (isOpen) {
            document.addEventListener('mousedown', handleClickOutside);
            document.addEventListener('keydown', handleEscape);
            window.addEventListener('resize', onClose);
            window.addEventListener('scroll', handleScroll, true);
        }

        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
            document.removeEventListener('keydown', handleEscape);
            window.removeEventListener('resize', onClose);
            window.removeEventListener('scroll', handleScroll, true);
        };
    }, [isOpen, onClose]);

    return createPortal(
        <AnimatePresence>
            {isOpen && (
                <motion.div
                    ref={menuRef}
                    initial={{ opacity: 0, scale: 0.95, y: -5 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.95, y: -5 }}
                    transition={{ duration: 0.1 }}
                    style={{
                        position: 'fixed',
                        left: menuPosition.x,
                        top: menuPosition.y,
                        zIndex: 100,
                    }}
                    className="bg-white dark:bg-slate-800 rounded-xl shadow-xl border border-slate-200 dark:border-slate-700 py-1.5 min-w-[min(160px,calc(100%-16px))] max-w-[calc(100%-16px)] max-h-[calc(100dvh-16px)] overflow-y-auto"
                >
                    {actions.map((action, index) => {
                        const Icon = action.icon;
                        return (
                            <React.Fragment key={action.id}>
                                {index > 0 && action.danger && (
                                    <div className="h-px bg-slate-200 dark:bg-slate-700 my-1" />
                                )}
                                <button
                                    onClick={() => {
                                        action.onClick();
                                        onClose();
                                    }}
                                    className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm transition-colors ${
                                        action.danger
                                            ? 'text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20'
                                            : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
                                    }`}
                                >
                                    <Icon className="h-4 w-4" />
                                    {action.label}
                                </button>
                            </React.Fragment>
                        );
                    })}
                </motion.div>
            )}
        </AnimatePresence>,
        document.body,
    );
};

// Helper function to generate node actions
export const getNodeContextActions = (
    nodeId: string,
    onDelete: (nodeId: string) => void,
    onStartEdge: (nodeId: string) => void,
    onSelectNode: (nodeId: string) => void
): ContextMenuAction[] => [
    {
        id: 'select',
        label: 'Select Node',
        icon: MousePointerIcon,
        onClick: () => onSelectNode(nodeId),
    },
    {
        id: 'startEdge',
        label: 'Start Edge From Here',
        icon: Share2Icon,
        onClick: () => onStartEdge(nodeId),
    },
    {
        id: 'delete',
        label: 'Delete Node',
        icon: Trash2Icon,
        onClick: () => onDelete(nodeId),
        danger: true,
    },
];

// Helper function to generate edge actions
export const getEdgeContextActions = (
    edgeId: string,
    onDelete: (edgeId: string) => void
): ContextMenuAction[] => [
    {
        id: 'delete',
        label: 'Delete Edge',
        icon: Trash2Icon,
        onClick: () => onDelete(edgeId),
        danger: true,
    },
];

export default ContextMenu;
