import { cn } from "../ui/utils";

interface KPIStatProps {
    label: string;
    value: string | number;
    trend?: string;
    trendDirection?: "up" | "down" | "neutral";
    className?: string;
}

export function KPIStat({ label, value, trend, trendDirection, className }: KPIStatProps) {
    return (
        <div
            className={cn(
                "flex flex-col rounded-2xl bg-white p-5 shadow-sm border border-black/5 transition-all hover:shadow-md",
                className
            )}
        >
            <span className="text-sm font-medium text-muted-foreground">{label}</span>
            <div className="mt-2 flex items-baseline gap-2">
                <span className="text-3xl font-semibold tracking-tight text-foreground">
                    {value}
                </span>
                {trend && (
                    <span
                        className={cn(
                            "text-xs font-medium",
                            trendDirection === "up" && "text-green-600",
                            trendDirection === "down" && "text-red-600",
                            trendDirection === "neutral" && "text-gray-500"
                        )}
                    >
                        {trend}
                    </span>
                )}
            </div>
        </div>
    );
}
