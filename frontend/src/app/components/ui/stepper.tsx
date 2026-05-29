import { Check, AlertCircle, Circle } from "lucide-react";
import { cn } from "./utils";

interface Step {
    number: number;
    label: string;
    description?: string;
    subtext?: string;
    isError?: boolean;
}

interface StepperProps {
    steps: Step[];
    currentStep: number;
    onStepClick?: (step: number) => void;
    className?: string;
}

export function Stepper({ steps, currentStep, onStepClick, className }: StepperProps) {
    return (
        <div className={cn("flex items-start gap-4 w-full", className)}>
            {steps.map((step, index) => {
                const isCompleted = currentStep > step.number;
                const isCurrent = currentStep === step.number;
                const isClickable = onStepClick && step.number < currentStep;

                return (
                    <div
                        key={step.number}
                        className={cn(
                            "flex-1 flex flex-col gap-2 relative",
                            isClickable && "cursor-pointer group"
                        )}
                        onClick={() => isClickable && onStepClick(step.number)}
                    >
                        {/* Compact Indicator Line */}
                        <div className="flex items-center gap-2">
                            <div className={cn(
                                "h-1 flex-1 rounded-full transition-all duration-300",
                                isCompleted ? "bg-primary" : isCurrent ? "bg-primary/20" : "bg-gray-100"
                            )}>
                                {isCurrent && <div className="h-full bg-primary transition-all duration-500" style={{ width: '40%' }} />}
                            </div>
                        </div>

                        <div className="flex items-start gap-2.5">
                            <div className={cn(
                                "mt-0.5 flex-shrink-0 transition-all duration-300",
                                isCompleted ? "text-primary" : isCurrent ? "text-primary" : "text-muted-foreground"
                            )}>
                                {isCompleted ? (
                                    <Check className="h-4 w-4 stroke-[3px]" />
                                ) : step.isError ? (
                                    <AlertCircle className="h-4 w-4 text-orange-500" />
                                ) : (
                                    <Circle className={cn("h-4 w-4 fill-current", isCurrent ? "scale-110" : "opacity-30")} />
                                )}
                            </div>

                            <div className="flex flex-col">
                                <span className={cn(
                                    "text-[13px] font-bold tracking-tight transition-colors",
                                    isCurrent ? "text-foreground" : "text-muted-foreground"
                                )}>
                                    {step.label}
                                </span>
                                {(step.subtext || step.description) && (
                                    <span className={cn(
                                        "text-[10px] font-medium leading-tight",
                                        step.isError ? "text-orange-600" : "text-muted-foreground"
                                    )}>
                                        {step.subtext || step.description}
                                    </span>
                                )}
                            </div>
                        </div>
                    </div>
                );
            })}
        </div>
    );
}
