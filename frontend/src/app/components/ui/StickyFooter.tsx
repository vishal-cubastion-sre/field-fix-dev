import { ReactNode } from "react";
import { cn } from "./utils";

interface StickyFooterProps {
    children: ReactNode;
    className?: string;
}

export function StickyFooter({ children, className }: StickyFooterProps) {
    return (
        <div className={cn(
            "fixed bottom-0 left-0 right-0 z-40 bg-white/80 backdrop-blur-md border-t border-gray-200 py-4 px-6 shadow-[0_-4px_20px_rgba(0,0,0,0.03)]",
            "transition-all duration-300 animate-in slide-in-from-bottom-full",
            className
        )}>
            <div className="max-w-7xl mx-auto flex items-center justify-between">
                {children}
            </div>
        </div>
    );
}
