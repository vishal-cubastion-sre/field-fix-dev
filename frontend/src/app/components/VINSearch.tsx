import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "./ui/card";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "./ui/table";
import { Badge } from "./ui/badge";
import { Search, FileText, ChevronLeft, ChevronRight, Loader2, Download } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "./ui/dialog";
import { request } from "../../lib/api";

interface VINStatus {
  fieldFixId: string;
  fieldFixName: string;
  status: string;
  regionCenter: string;
  country: string;
  laborHrs: number;
  targetDate: string;
  agingDays: number;
  filingRequired: boolean;
  filingDate: string | null;
}

interface VINSearchResponse {
  results?: VINStatus[];
  total: number;
  page: number;
}

export function VINSearch() {
  const [searchVIN, setSearchVIN] = useState("");
  const [searchResults, setSearchResults] = useState<VINStatus[]>([]);
  const [loading, setLoading] = useState(false);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [showUpdateDialog, setShowUpdateDialog] = useState(false);
  const [selectedVIN, setSelectedVIN] = useState<VINStatus | null>(null);

  const handleSearch = async (targetPage = 1) => {
    if (!searchVIN.trim()) return;

    setLoading(true);
    try {
      const data = await request<VINSearchResponse>(`/api/vins/${searchVIN}?page=${targetPage}&pageSize=${pageSize}`);

      if (data.results) {
        setSearchResults(data.results);
        setTotal(data.total);
        setPage(data.page);
      } else {
        setSearchResults([]);
        setTotal(0);
      }
    } catch (error) {
      console.error("Failed to fetch VIN data:", error);
      setSearchResults([]);
    } finally {
      setLoading(false);
    }
  };

  const handleUpdateStatus = (vinStatus: VINStatus) => {
    setSelectedVIN(vinStatus);
    setShowUpdateDialog(true);
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'completed': return <Badge variant="released">Completed</Badge>;
      case 'in_progress': return <Badge variant="pending">In Progress</Badge>;
      default: return <Badge variant="onHold">Pending</Badge>;
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <div className="flex justify-between items-center">
        <div>
          <h2 className="text-3xl font-bold tracking-tight mb-1">VIN Global Search</h2>
          <p className="text-muted-foreground">Track lifecycle and compliance across all field fixes for a specific vehicle.</p>
        </div>
        <div className="flex gap-2">
          {/* Action buttons could go here */}
        </div>
      </div>

      {/* Search Card */}
      <Card className="border-0 shadow-sm ring-1 ring-black/5">
        <CardHeader>
          <CardTitle className="text-lg">Vehicle Lookup</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex gap-4">
            <div className="flex-1 relative">
              <Input
                id="vinSearch"
                value={searchVIN}
                onChange={(e) => setSearchVIN(e.target.value.toUpperCase())}
                onKeyDown={(e) => e.key === 'Enter' && handleSearch(1)}
                placeholder="Enter 17-character VIN (e.g., WBA8D9C...)"
                className="pl-4 h-12 text-lg font-mono tracking-wider"
              />
            </div>
            <Button onClick={() => handleSearch(1)} size="lg" className="px-8 h-12" disabled={loading}>
              {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : "SEARCH"}
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Results */}
      {searchResults.length > 0 && (
        <Card className="border-0 shadow-sm ring-1 ring-black/5 overflow-hidden">
          <CardHeader className="bg-gray-50/50 border-b border-gray-100 flex flex-row items-center justify-between py-4">
            <div>
              <CardTitle className="text-base font-bold flex items-center gap-2">
                Search Results for <span className="font-mono text-primary">{searchVIN}</span>
              </CardTitle>
              <p className="text-xs text-muted-foreground">
                Showing {((page - 1) * pageSize) + 1} to {Math.min(page * pageSize, total)} of {total} records
              </p>
            </div>
            <Button variant="ghost" size="sm" className="h-8 gap-1.5">
              <Download className="h-4 w-4" /> Export full history
            </Button>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <Table variant="data">
                <TableHeader className="bg-white">
                  <TableRow className="hover:bg-transparent border-b">
                    <TableHead className="w-[300px] py-4">Campaign Name</TableHead>
                    <TableHead>Execution Status</TableHead>
                    <TableHead>Region/MPC</TableHead>
                    <TableHead>Aging</TableHead>
                    <TableHead>Target Date</TableHead>
                    <TableHead>Filing Info</TableHead>
                    <TableHead className="text-right pr-6">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {searchResults.map((result, index) => (
                    <TableRow key={index} className="group hover:bg-gray-50/50 transition-colors">
                      <TableCell className="font-semibold py-4">
                        {result.fieldFixName}
                      </TableCell>
                      <TableCell>
                        {getStatusBadge(result.status)}
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-col">
                          <span className="text-sm font-medium">{result.regionCenter}</span>
                          <span className="text-[10px] text-muted-foreground uppercase">{result.country}</span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <span className={`text-sm font-bold ${result.agingDays > 60 ? 'text-red-600' : 'text-zinc-700'}`}>
                          {result.agingDays} Days
                        </span>
                      </TableCell>
                      <TableCell className="text-sm text-zinc-600">
                        {result.targetDate ? new Date(result.targetDate).toLocaleDateString() : 'N/A'}
                      </TableCell>
                      <TableCell>
                        {result.filingRequired ? (
                          <div className="flex flex-col gap-1">
                            <Badge variant="outline" className="text-[10px] bg-blue-50/50 text-blue-700 border-blue-200">Required</Badge>
                            <span className="text-[10px] text-muted-foreground">{result.filingDate ? new Date(result.filingDate).toLocaleDateString() : 'Pending'}</span>
                          </div>
                        ) : (
                          <span className="text-xs text-zinc-400">Not Req.</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right pr-6">
                        <div className="flex justify-end gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                          <Button variant="ghost" size="sm" className="h-8 w-8 p-0" onClick={() => handleUpdateStatus(result)}>
                            <FileText className="h-4 w-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </CardContent>
          <div className="bg-gray-50/50 border-t border-gray-100 p-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground">Rows per page</span>
              <select
                className="text-xs border rounded h-7 px-1"
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setTimeout(() => handleSearch(1), 0);
                }}
              >
                <option value={10}>10</option>
                <option value={25}>25</option>
                <option value={50}>50</option>
              </select>
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                className="h-8 w-8 p-0"
                disabled={page === 1}
                onClick={() => handleSearch(page - 1)}
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <span className="text-xs font-medium">Page {page} of {Math.ceil(total / pageSize)}</span>
              <Button
                variant="outline"
                size="sm"
                className="h-8 w-8 p-0"
                disabled={page >= Math.ceil(total / pageSize)}
                onClick={() => handleSearch(page + 1)}
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </Card>
      )}

      {/* No Results Message */}
      {!loading && searchVIN && searchResults.length === 0 && (
        <Card className="border-0 shadow-sm ring-1 ring-black/5 mt-6">
          <CardContent className="text-center py-20">
            <div className="mx-auto w-12 h-12 bg-gray-100 rounded-full flex items-center justify-center mb-4 text-gray-300">
              <Search className="h-6 w-6" />
            </div>
            <h3 className="text-lg font-semibold text-gray-900">No records found</h3>
            <p className="text-muted-foreground max-w-xs mx-auto">We couldn't find any campaign history for VIN <b>{searchVIN}</b>. Please check the identifier and try again.</p>
          </CardContent>
        </Card>
      )}

      {/* Update Status Dialog */}
      <Dialog open={showUpdateDialog} onOpenChange={setShowUpdateDialog}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Campaign Details & Compliance</DialogTitle>
            <DialogDescription className="font-mono text-primary font-bold">
              {searchVIN}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-6 pt-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1">
                <p className="text-[10px] uppercase font-bold text-muted-foreground">Campaign</p>
                <p className="text-sm font-semibold">{selectedVIN?.fieldFixName}</p>
              </div>
              <div className="space-y-1">
                <p className="text-[10px] uppercase font-bold text-muted-foreground">Market</p>
                <p className="text-sm font-semibold">{selectedVIN?.regionCenter}</p>
              </div>
            </div>

            <div className="p-4 bg-zinc-50 rounded-lg border border-zinc-100 space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">Reporting Status</span>
                {selectedVIN && getStatusBadge(selectedVIN.status)}
              </div>
              <div className="grid grid-cols-2 gap-4 border-t border-zinc-200 pt-4">
                <div>
                  <Label htmlFor="completedDate" className="text-xs">Filing Date</Label>
                  <Input id="completedDate" type="date" className="mt-1 h-8 text-xs" defaultValue={selectedVIN?.filingDate?.split('T')[0] || ''} />
                </div>
                <div>
                  <Label htmlFor="remarks" className="text-xs">Labor Claimed</Label>
                  <Input id="remarks" value={selectedVIN?.laborHrs + ' hrs'} readOnly className="mt-1 h-8 text-xs bg-zinc-100" />
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setShowUpdateDialog(false)} size="sm">
                Close
              </Button>
              <Button onClick={() => setShowUpdateDialog(false)} className="bg-zinc-900" size="sm">Verify Compliance</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
