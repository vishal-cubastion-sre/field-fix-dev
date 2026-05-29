import { SlidersHorizontal, X } from "lucide-react";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "../ui/popover";
import { Badge } from "../ui/badge";
import { cn } from "../ui/utils";

interface FilterBarProps {
    onSearchChange: (value: string) => void;
    searchValue: string;
    placeholder?: string;
    onClearFilters?: () => void;
    children?: React.ReactNode; // For filter dropdowns
    className?: string;
}

export function FilterBar({
    onSearchChange,
    searchValue,
    placeholder = "Search...",
    onClearFilters,
    children,
    className
}: FilterBarProps) {
    return (
        <div className={cn("flex flex-col gap-4 md:flex-row md:items-center py-4", className)}>
            <div className="relative flex-1 max-w-md">
                <Input
                    placeholder={placeholder}
                    value={searchValue}
                    onChange={(e) => onSearchChange(e.target.value)}
                    className="pl-4 bg-white border-0 shadow-sm ring-1 ring-inset ring-gray-300 focus-visible:ring-2 focus-visible:ring-primary h-10 rounded-xl"
                />
                {searchValue && (
                    <button
                        onClick={() => onSearchChange("")}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    >
                        <X className="h-4 w-4" />
                    </button>
                )}
            </div>

            <div className="flex items-center gap-2 overflow-x-auto pb-2 md:pb-0 no-scrollbar">
                {children}

                {onClearFilters && (
                    <Button variant="ghost" size="sm" onClick={onClearFilters} className="text-muted-foreground">
                        Clear
                    </Button>
                )}
            </div>
        </div>
    );
}
