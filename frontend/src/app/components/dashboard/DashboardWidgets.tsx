import { Button } from "../ui/button";
import { Progress } from "../ui/progress";
import { Badge } from "../ui/badge";
import {
    ArrowUpRight,
    ArrowDownRight,
    MoreHorizontal,
    CheckCircle2,
    Clock,
    AlertCircle,
    PlayCircle,
    PauseCircle,
    FileText
} from "lucide-react";
import {
    BarChart,
    Bar,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    ResponsiveContainer,
    LineChart,
    Line,
    AreaChart,
    Area
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "../ui/card";
import { Avatar, AvatarFallback } from "../ui/avatar";

/* --- 1. Stat Card --- */
interface StatCardProps {
    title: string;
    value: string;
    total?: string;
    trend?: string;
    trendDirection?: "up" | "down";
    icon: React.ReactNode;
    colorTheme: "blue" | "green" | "orange" | "gray";
}

export function StatCard({ title, value, total, trend, trendDirection, icon, colorTheme }: StatCardProps) {
    const themeStyles = {
        blue: { bg: "bg-blue-50", text: "text-blue-600", iconBg: "bg-blue-100" },
        green: { bg: "bg-green-50", text: "text-green-600", iconBg: "bg-green-100" },
        orange: { bg: "bg-orange-50", text: "text-orange-600", iconBg: "bg-orange-100" },
        gray: { bg: "bg-gray-50", text: "text-gray-600", iconBg: "bg-gray-100" },
    };

    const currentTheme = themeStyles[colorTheme];

    return (
        <Card className="border-none shadow-sm hover:shadow-md transition-all">
            <CardContent className="p-5">
                <div className="flex justify-between items-start mb-4">
                    <div className={`p-2 rounded-lg ${currentTheme.iconBg} ${currentTheme.text}`}>
                        {icon}
                    </div>
                    {trend && (
                        <div className={`flex items-center gap-1 text-xs font-medium px-2 py-1 rounded-full ${trendDirection === "up" ? "bg-green-100 text-green-700" : "bg-red-100 text-red-700"
                            }`}>
                            {trendDirection === "up" ? <ArrowUpRight className="h-3 w-3" /> : <ArrowDownRight className="h-3 w-3" />}
                            {trend}
                        </div>
                    )}
                </div>
                <div>
                    <p className="text-sm font-medium text-gray-500 mb-1">{title}</p>
                    <div className="flex items-baseline gap-1">
                        <h3 className="text-2xl font-bold text-gray-900">{value}</h3>
                        {total && <span className="text-sm text-gray-400">/ {total}</span>}
                    </div>
                </div>
                <div className="mt-4">
                    <div className="h-1.5 w-full bg-gray-100 rounded-full overflow-hidden">
                        <div
                            className={`h-full rounded-full ${currentTheme.bg.replace('bg-', 'bg-').replace('50', '500')}`}
                            style={{ width: total ? `${Math.min(100, (Number(value) / Number(total)) * 100)}%` : '60%' }}
                        />
                    </div>
                </div>
            </CardContent>
        </Card>
    );
}

/* --- 2. Field Fix Progress Overview --- */
interface FieldFixSummary {
    id: string;
    name: string;
    status: string;
    progress: number;
    date: string;
}

export function ProgressOverviewCard({ data }: { data: FieldFixSummary[] }) {
    return (
        <Card className="border-none shadow-sm h-full">
            <CardHeader className="flex flex-row items-center justify-between pb-2 border-b border-gray-50">
                <div className="flex items-center gap-2">
                    <div className="h-6 w-1 bg-[#D80C0C] rounded-full"></div>
                    <div>
                        <CardTitle className="text-base font-bold text-gray-900">Field Fixes Progress Overview</CardTitle>
                        <CardDescription className="text-xs">Real-time tracking of active field fixes</CardDescription>
                    </div>
                </div>
                <Button variant="ghost" size="sm" className="text-[#6A7282] hover:text-[#6A7282] text-xs font-bold hover:bg-[#F5F6F8]">
                    View All
                </Button>
            </CardHeader>
            <CardContent className="p-0">
                <div className="divide-y divide-gray-50">
                    {data.map((item) => (
                        <div key={item.id} className="p-4 hover:bg-gray-50/50 transition-colors flex items-center justify-between gap-4">
                            <div className="flex items-center gap-3">
                                <div className="h-8 w-8 rounded-full bg-orange-100 flex items-center justify-center text-orange-600 font-bold text-xs">
                                    FF
                                </div>
                                <div>
                                    <p className="text-sm font-semibold text-gray-900">{item.name}</p>
                                    <div className="flex items-center gap-2 text-xs text-gray-500">
                                        <span className="font-mono bg-gray-100 px-1 rounded">{item.id}</span>
                                        <span>• {item.date}</span>
                                    </div>
                                </div>
                            </div>
                            <div className="flex items-center gap-4 flex-1 justify-end max-w-[200px]">
                                <div className="w-24 text-right">
                                    <span className="text-xs font-bold text-gray-700">{item.progress}%</span>
                                    <Progress value={item.progress} className="h-1.5 mt-1" />
                                </div>
                                <Button variant="ghost" size="icon" className="h-8 w-8 text-gray-400">
                                    <MoreHorizontal className="h-4 w-4" />
                                </Button>
                            </div>
                        </div>
                    ))}
                </div>
            </CardContent>
        </Card>
    );
}

/* --- 3. VIN Completion Trend Graph --- */
const defaultVinData = [
    { name: 'Sep 2023', value: 2400 },
    { name: 'Oct 2023', value: 1398 },
    { name: 'Nov 2023', value: 9800 },
];

export function VinTrendGraph({ data }: { data?: { month: string; value: number }[] }) {
    const chartData = (data && data.length > 0)
        ? data.map((d) => ({ name: d.month, value: d.value }))
        : defaultVinData;
    return (
        <Card className="border-none shadow-sm h-full">
            <CardHeader className="pb-2">
                <CardTitle className="text-base font-bold text-gray-900">VIN Completion Trend Graph</CardTitle>
            </CardHeader>
            <CardContent className="h-[250px]">
                <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData} barSize={40}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f0f0f0" />
                        <XAxis dataKey="name" axisLine={false} tickLine={false} fontSize={10} tick={{ fill: '#6b7280' }} dy={10} />
                        <YAxis axisLine={false} tickLine={false} fontSize={10} tick={{ fill: '#6b7280' }} />
                        <Tooltip
                            cursor={{ fill: '#f9fafb' }}
                            contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)' }}
                        />
                        <Bar dataKey="value" fill="#059669" radius={[4, 4, 0, 0]} />
                    </BarChart>
                </ResponsiveContainer>
            </CardContent>
        </Card>
    );
}

/* --- 4. Recent Remarks --- */
interface RemarkItem {
    id: string;
    fieldFixName: string;
    remarks: string;
    actedAt: string | null;
    actedBy: string | null;
    role?: string;
}
const defaultRemarks: RemarkItem[] = [
    { id: "1", fieldFixName: "FF_New_15/09/2024_01", remarks: "Verification process needs additional review.", actedAt: null, actedBy: "Hiroshi" },
    { id: "2", fieldFixName: "FF_New_29/08/2024_04", remarks: "Technical document scan need to update.", actedAt: null, actedBy: "Akira" },
];

export function RecentRemarks({ remarks }: { remarks?: RemarkItem[] }) {
    const list = remarks && remarks.length > 0 ? remarks : defaultRemarks;
    const formatTime = (iso: string | null) => {
        if (!iso) return "—";
        const d = new Date(iso);
        const now = new Date();
        const diffMs = now.getTime() - d.getTime();
        const diffM = Math.floor(diffMs / 60000);
        const diffH = Math.floor(diffM / 60);
        const diffD = Math.floor(diffH / 24);
        if (diffM < 60) return `${diffM} min ago`;
        if (diffH < 24) return `${diffH} hours ago`;
        return `${diffD} days ago`;
    };
    return (
        <Card className="border-none shadow-sm h-full">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
                <div className="flex items-center gap-2">
                    <div className="p-1.5 bg-red-100 rounded-md">
                        <FileText className="h-4 w-4 text-[#D80C0C]" />
                    </div>
                    <CardTitle className="text-base font-bold text-gray-900">Recent Remarks</CardTitle>
                </div>
                <Button variant="ghost" className="text-[#6A7282] text-xs h-auto p-0 hover:bg-transparent hover:underline">View All</Button>
            </CardHeader>
            <CardContent className="space-y-4">
                {list.map((remark) => (
                    <div key={remark.id} className="flex gap-3 items-start p-3 bg-orange-50/50 rounded-lg border border-orange-100">
                        <Avatar className="h-8 w-8 mt-1 border border-orange-200">
                            <AvatarFallback className="bg-orange-100 text-orange-700 text-xs font-bold">
                                {(remark.actedBy || "?").slice(0, 1).toUpperCase()}
                            </AvatarFallback>
                        </Avatar>
                        <div className="space-y-1">
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-bold text-gray-900">{remark.fieldFixName}</span>
                                <Badge variant="secondary" className="text-[10px] h-4 bg-white text-gray-400 font-normal">{formatTime(remark.actedAt)}</Badge>
                            </div>
                            <p className="text-xs text-gray-600 leading-relaxed font-medium">{remark.remarks}</p>
                        </div>
                    </div>
                ))}
            </CardContent>
        </Card>
    );
}

/* --- 5. Campaign Progress Chart --- */
const defaultCampaignData = Array.from({ length: 20 }, (_, i) => ({
    name: i,
    service: 20 + Math.random() * 30 + Math.sin(i / 2) * 20,
    recall: 40 + Math.random() * 20 + Math.cos(i / 2) * 15,
}));

export function CampaignProgressChart({ data }: { data?: { name: string; count: number }[] }) {
    const hasApiData = data && data.length > 0;
    const barData = hasApiData
        ? data!.map((d) => ({ name: d.name, count: d.count }))
        : defaultCampaignData.map((d, i) => ({ name: String(i), count: d.service + d.recall }));
    return (
        <Card className="border-none shadow-sm h-full">
            <CardHeader className="pb-2">
                <CardTitle className="text-base font-bold text-gray-900">Campaign Progress</CardTitle>
                <CardDescription>Field fix count by campaign type</CardDescription>
            </CardHeader>
            <CardContent className="h-[280px]">
                {hasApiData ? (
                    <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={barData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f0f0f0" />
                            <XAxis dataKey="name" axisLine={false} tickLine={false} fontSize={10} tick={{ fill: '#6b7280' }} />
                            <YAxis axisLine={false} tickLine={false} fontSize={10} tick={{ fill: '#6b7280' }} />
                            <Tooltip />
                            <Bar dataKey="count" fill="#D80C0C" radius={[4, 4, 0, 0]} name="Count" />
                        </BarChart>
                    </ResponsiveContainer>
                ) : (
                    <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={defaultCampaignData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f0f0f0" />
                            <XAxis dataKey="name" hide />
                            <YAxis axisLine={false} tickLine={false} fontSize={10} tick={{ fill: '#6b7280' }} />
                            <Tooltip />
                            <Line type="monotone" dataKey="service" stroke="#D80C0C" strokeWidth={2} dot={false} name="Service" />
                            <Line type="monotone" dataKey="recall" stroke="#059669" strokeWidth={2} dot={false} name="Recall" />
                        </LineChart>
                    </ResponsiveContainer>
                )}
            </CardContent>
        </Card>
    );
}

/* --- 6. Recent Activities --- */
interface ActivityItem {
    id: string;
    fieldFixName: string;
    action: string;
    actedAt: string | null;
    actedBy: string | null;
}
const defaultActivities: ActivityItem[] = [
    { id: "1", fieldFixName: "FF_New_28/08/2024_01", action: "approved", actedAt: null, actedBy: null },
    { id: "2", fieldFixName: "FF_New_29/08/2024_04", action: "returned", actedAt: null, actedBy: null },
];

export function RecentActivities({ activities }: { activities?: ActivityItem[] }) {
    const list = activities && activities.length > 0 ? activities : defaultActivities;
    const formatTime = (iso: string | null) => {
        if (!iso) return "—";
        const d = new Date(iso);
        const now = new Date();
        const diffMs = now.getTime() - d.getTime();
        const diffH = Math.floor(diffMs / 3600000);
        const diffD = Math.floor(diffH / 24);
        if (diffH < 24) return `${diffH} hours ago`;
        return `${diffD} days ago`;
    };
    return (
        <Card className="border-none shadow-sm h-full">
            <CardHeader className="pb-2 flex flex-row items-center justify-between">
                <div className="flex items-center gap-2">
                    <div className="p-1.5 bg-[#D80C0C] rounded-md text-white">
                        <Clock className="h-4 w-4" />
                    </div>
                    <div>
                        <CardTitle className="text-base font-bold text-gray-900">Recent Activities</CardTitle>
                        <CardDescription className="text-xs">Latest Field Fix updates</CardDescription>
                    </div>
                </div>
            </CardHeader>
            <CardContent>
                <div className="relative pl-4 border-l border-gray-100 space-y-6">
                    {list.map((item) => (
                        <div key={item.id} className="relative">
                            <div className={`absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-white ${item.action === 'approved' ? 'bg-green-500' : 'bg-orange-500'}`}></div>
                            <div className="flex items-center justify-between">
                                <div>
                                    <p className="text-sm font-bold text-gray-900">{item.fieldFixName}</p>
                                    <p className="text-xs text-gray-500">{formatTime(item.actedAt)}</p>
                                </div>
                                <Badge variant="outline" className={`text-[10px] ${item.action === 'approved' ? 'bg-green-50 text-green-700 border-green-200' : 'bg-orange-50 text-orange-700 border-orange-200'}`}>
                                    {item.action === 'approved' ? 'Approved' : 'Returned'}
                                </Badge>
                            </div>
                        </div>
                    ))}
                </div>
            </CardContent>
        </Card>
    );
}
