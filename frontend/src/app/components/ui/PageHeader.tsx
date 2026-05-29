import { ReactNode } from "react";
import { cn } from "./utils";

interface PageHeaderProps {
    title: string;
    subtitle?: string;
    action?: ReactNode;
    breadcrumb?: ReactNode;
    className?: string;
}

export function PageHeader({ title, subtitle, action, breadcrumb, className }: PageHeaderProps) {
    return (
        <div className={cn("mb-8 flex flex-col gap-4 md:flex-row md:items-end md:justify-between", className)}>
            <div className="space-y-1.5">
                {breadcrumb && (
                    <div className="flex items-center text-xs font-medium text-muted-foreground">
                        {breadcrumb}
                    </div>
                )}
                <h1 className="text-2xl font-bold tracking-tight text-foreground">{title}</h1>
                {subtitle && (
                    <p className="text-sm text-muted-foreground font-medium">
                        {subtitle}
                    </p>
                )}
            </div>
            {action && (
                <div className="flex items-center gap-3">
                    {action}
                </div>
            )}
        </div>
    );
}
