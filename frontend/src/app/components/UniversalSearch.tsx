import { useState } from "react";
import { FieldFix } from "../App";
import { Card, CardContent, CardHeader, CardTitle } from "./ui/card";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "./ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "./ui/table";
import { Badge } from "./ui/badge";
import { tagPalette } from "./tagPalette";
import { cn } from "./ui/utils";
import { Eye, Download } from "lucide-react";

interface UniversalSearchProps {
  fieldFixes: FieldFix[];
  onViewFieldFix: (fieldFix: FieldFix) => void;
}

import { PageHeader } from "./ui/PageHeader";

export function UniversalSearch({ fieldFixes, onViewFieldFix }: UniversalSearchProps) {
  const [filters, setFilters] = useState({
    ffName: "",
    qmCode: "",
    campaignType: "all",
    severity: "all",
    status: "all",
    country: "all",
    regionCenter: "all",
    model: "all",
    dateFrom: "",
    dateTo: "",
  });

  const [searchResults, setSearchResults] = useState<FieldFix[]>([]);
  const [hasSearched, setHasSearched] = useState(false);

  const handleSearch = () => {
    let results = [...fieldFixes];

    // Apply filters
    if (filters.ffName) {
      results = results.filter(ff =>
        ff.name.toLowerCase().includes(filters.ffName.toLowerCase())
      );
    }
    if (filters.qmCode) {
      results = results.filter(ff =>
        ff.qmCode.toLowerCase().includes(filters.qmCode.toLowerCase())
      );
    }
    if (filters.campaignType !== "all") {
      results = results.filter(ff => ff.campaignType === filters.campaignType);
    }
    if (filters.severity !== "all") {
      results = results.filter(ff => ff.severity === filters.severity);
    }
    if (filters.status !== "all") {
      results = results.filter(ff => ff.status === filters.status);
    }
    if (filters.country !== "all") {
      results = results.filter(ff => ff.countryId === filters.country);
    }
    if (filters.regionCenter !== "all") {
      results = results.filter(ff => ff.regionCenter === filters.regionCenter);
    }
    if (filters.model !== "all") {
      results = results.filter(ff => ff.vehicleModelId === filters.model);
    }
    if (filters.dateFrom) {
      results = results.filter(ff => ff.qmReleaseDate >= filters.dateFrom);
    }
    if (filters.dateTo) {
      results = results.filter(ff => ff.qmReleaseDate <= filters.dateTo);
    }

    setSearchResults(results);
    setHasSearched(true);
  };

  const handleReset = () => {
    setFilters({
      ffName: "",
      qmCode: "",
      campaignType: "all",
      severity: "all",
      status: "all",
      country: "all",
      regionCenter: "all",
      model: "all",
      dateFrom: "",
      dateTo: "",
    });
    setSearchResults([]);
    setHasSearched(false);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Universal Search"
        subtitle="Search across all historical and active field fix campaigns."
        breadcrumb={<span>Intelligence</span>}
        action={
          <Button variant="outline" className="gap-2">
            <Download className="h-4 w-4" /> Export Results
          </Button>
        }
      />

      {/* Search Filters */}
      <Card>
        <CardHeader>
          <CardTitle>Search Criteria</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <Label htmlFor="ffName">Field Fix Name</Label>
              <Input
                id="ffName"
                value={filters.ffName}
                onChange={(e) => setFilters({ ...filters, ffName: e.target.value })}
                placeholder="Enter field fix name"
              />
            </div>

            <div>
              <Label htmlFor="qmCode">FF QM Code</Label>
              <Input
                id="qmCode"
                value={filters.qmCode}
                onChange={(e) => setFilters({ ...filters, qmCode: e.target.value })}
                placeholder="Enter QM code"
              />
            </div>

            <div>
              <Label htmlFor="campaignType">Campaign Type</Label>
              <Select
                value={filters.campaignType}
                onValueChange={(value) => setFilters({ ...filters, campaignType: value })}
              >
                <SelectTrigger id="campaignType">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Types</SelectItem>
                  <SelectItem value="Service">Service Campaign</SelectItem>
                  <SelectItem value="Recall">Recall Campaign</SelectItem>
                  <SelectItem value="Fix Before Registration">Fix Before Registration</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label htmlFor="severity">Severity</Label>
              <Select
                value={filters.severity}
                onValueChange={(value) => setFilters({ ...filters, severity: value })}
              >
                <SelectTrigger id="severity">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Severities</SelectItem>
                  <SelectItem value="High">High</SelectItem>
                  <SelectItem value="Medium">Medium</SelectItem>
                  <SelectItem value="Low">Low</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label htmlFor="status">Status</Label>
              <Select
                value={filters.status}
                onValueChange={(value) => setFilters({ ...filters, status: value })}
              >
                <SelectTrigger id="status">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Statuses</SelectItem>
                  <SelectItem value="saved">Saved</SelectItem>
                  <SelectItem value="pending">Pending Approval</SelectItem>
                  <SelectItem value="released">Released</SelectItem>
                  <SelectItem value="archived">Archived</SelectItem>
                  <SelectItem value="hold">Hold</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label htmlFor="country">Country</Label>
              <Select
                value={filters.country}
                onValueChange={(value) => setFilters({ ...filters, country: value })}
              >
                <SelectTrigger id="country">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Countries</SelectItem>
                  <SelectItem value="Germany">Germany</SelectItem>
                  <SelectItem value="Japan">Japan</SelectItem>
                  <SelectItem value="USA">USA</SelectItem>
                  <SelectItem value="Australia">Australia</SelectItem>
                  <SelectItem value="France">France</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label htmlFor="regionCenter">Regional Office</Label>
              <Select
                value={filters.regionCenter}
                onValueChange={(value) => setFilters({ ...filters, regionCenter: value })}
              >
                <SelectTrigger id="regionCenter">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Regional Offices</SelectItem>
                  <SelectItem value="Europe Central">Europe Central</SelectItem>
                  <SelectItem value="Europe West">Europe West</SelectItem>
                  <SelectItem value="Asia Pacific">Asia Pacific</SelectItem>
                  <SelectItem value="North America">North America</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label htmlFor="model">Model</Label>
              <Select
                value={filters.model}
                onValueChange={(value) => setFilters({ ...filters, model: value })}
              >
                <SelectTrigger id="model">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Models</SelectItem>
                  <SelectItem value="Truck">Truck</SelectItem>
                  <SelectItem value="Bus">Bus</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label htmlFor="dateFrom">QM Release Date From</Label>
              <Input
                id="dateFrom"
                type="date"
                value={filters.dateFrom}
                onChange={(e) => setFilters({ ...filters, dateFrom: e.target.value })}
              />
            </div>

            <div>
              <Label htmlFor="dateTo">QM Release Date To</Label>
              <Input
                id="dateTo"
                type="date"
                value={filters.dateTo}
                onChange={(e) => setFilters({ ...filters, dateTo: e.target.value })}
              />
            </div>
          </div>

          <div className="flex gap-2 pt-4">
            <Button onClick={handleSearch}>
              Search
            </Button>
            <Button variant="outline" onClick={handleReset}>
              Reset Filters
            </Button>
            <Button variant="outline" className="ml-auto">
              <Download className="h-4 w-4 mr-2" />
              Export Results
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Search Results */}
      {hasSearched && (
        <Card className="mt-6">
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle>Search Results</CardTitle>
              <span className="text-sm text-gray-500">
                {searchResults.length} field fix(es) found
              </span>
            </div>
          </CardHeader>
          <CardContent>
            {searchResults.length > 0 ? (
              <div className="overflow-x-auto">
                <Table variant="data">
                  <TableHeader>
                    <TableRow>
                      <TableHead>Field Fix Name</TableHead>
                      <TableHead>QM Code</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead>Severity</TableHead>
                      <TableHead>Country</TableHead>
                      <TableHead>Regional Office</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Release Date</TableHead>
                      <TableHead>Progress</TableHead>
                      <TableHead>Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {searchResults.map((ff) => (
                      <TableRow key={ff.id}>
                        <TableCell className="font-medium">{ff.name}</TableCell>
                        <TableCell>{ff.qmCode}</TableCell>
                        <TableCell>
                          <Badge
                            variant="outline"
                            className={cn(
                              "rounded-md border-0 text-[11px] font-semibold",
                              ff.campaignType === "Recall"
                                ? tagPalette.campaignRecall
                                : ff.campaignType === "Service"
                                  ? tagPalette.campaignService
                                  : tagPalette.campaignOther,
                            )}
                          >
                            {ff.campaignType}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <Badge variant={ff.severity === "High" ? "destructive" : "secondary"}>
                            {ff.severity}
                          </Badge>
                        </TableCell>
                        <TableCell>{ff.countryId || "-"}</TableCell>
                        <TableCell>{ff.regionCenter || "-"}</TableCell>
                        <TableCell>
                          <Badge variant="outline">{ff.status}</Badge>
                        </TableCell>
                        <TableCell>{ff.qmReleaseDate}</TableCell>
                        <TableCell>
                          {Math.round((ff.completedVINs / ff.totalVINs) * 100)}%
                        </TableCell>
                        <TableCell>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => onViewFieldFix(ff)}
                          >
                            <Eye className="h-4 w-4" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            ) : (
              <div className="text-center py-12 text-gray-500">
                No field fixes found matching your search criteria
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
