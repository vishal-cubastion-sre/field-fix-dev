import { ArrowRight } from "lucide-react";
import { cn } from "../ui/utils";

interface TileCardProps {
    title: string;
    description: string;
    icon?: React.ReactNode;
    onClick?: () => void;
    className?: string;
    actionText?: string;
}

export function TileCard({
    title,
    description,
    icon,
    onClick,
    className,
    actionText = "Open",
}: TileCardProps) {
    return (
        <div
            onClick={onClick}
            className={cn(
                "group relative flex flex-col justify-between overflow-hidden rounded-2xl bg-white p-6 shadow-sm border border-black/5 transition-all hover:shadow-md hover:border-black/10 cursor-pointer",
                className
            )}
        >
            <div className="mb-4">
                <div className="mb-4 inline-flex items-center justify-center rounded-full bg-secondary/50 p-2.5 text-primary">
                    {icon}
                </div>
                <h3 className="text-lg font-semibold text-foreground group-hover:text-primary transition-colors">
                    {title}
                </h3>
                <p className="mt-2 text-sm text-muted-foreground leading-relaxed">
                    {description}
                </p>
            </div>

            <div className="flex items-center text-sm font-medium text-primary opacity-0 -translate-x-2 transition-all group-hover:opacity-100 group-hover:translate-x-0">
                {actionText} <ArrowRight className="ml-1 h-4 w-4" />
            </div>
        </div>
    );
}
