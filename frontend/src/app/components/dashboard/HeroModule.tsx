import { Button } from "../ui/button";
import { cn } from "../ui/utils";

interface HeroAction {
    label: string;
    onClick: () => void;
    variant?: "default" | "secondary" | "outline" | "ghost";
}

interface HeroModuleProps {
    title: string;
    description: string;
    actions?: HeroAction[];
    className?: string;
    children?: React.ReactNode;
}

export function HeroModule({
    title,
    description,
    actions,
    className,
    children,
}: HeroModuleProps) {
    return (
        <div
            className={cn(
                "relative overflow-hidden rounded-3xl bg-white p-8 shadow-sm border border-black/5 md:p-12 lg:flex lg:items-center lg:justify-between lg:gap-8",
                className
            )}
        >
            <div className="flex-1 space-y-6">
                <div className="space-y-2">
                    <h1 className="text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
                        {title}
                    </h1>
                    <p className="max-w-xl text-lg text-muted-foreground leading-relaxed">
                        {description}
                    </p>
                </div>

                {actions && actions.length > 0 && (
                    <div className="flex flex-wrap gap-3 pt-2">
                        {actions.map((action, index) => (
                            <Button
                                key={index}
                                variant={action.variant || (index === 0 ? "default" : "outline")}
                                size="lg"
                                onClick={action.onClick}
                                className="rounded-full px-8"
                            >
                                {action.label}
                            </Button>
                        ))}
                    </div>
                )}
            </div>

            {children && (
                <div className="mt-8 flex-1 lg:mt-0 lg:flex lg:justify-end">
                    {children}
                </div>
            )}
        </div>
    );
}
