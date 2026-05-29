import { useState } from "react";
import { FieldFix, UserRole } from "../App";
import { Card, CardContent, CardHeader, CardTitle } from "./ui/card";
import { Button } from "./ui/button";
import { Badge } from "./ui/badge";
import { tagPalette } from "./tagPalette";
import { cn } from "./ui/utils";
import { Progress } from "./ui/progress";
import { ChevronRight, ChevronDown, Download } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "./ui/dialog";
import { StandardVinTable } from "./field-fix/StandardVinTable";
import type { StandardVinRow } from "./field-fix/standardVinRow";
import { formatProductionDateDdMmYyyy } from "./field-fix/standardVinRow";

interface EnhancedDashboardProps {
  fieldFixes: FieldFix[];
  userRole: UserRole;
}

interface VINDetail {
  vin: string;
  status: "Completed" | "In Progress" | "Not Started";
  completedDate?: string;
  claimStatus: "Submitted" | "Pending" | "Not Submitted";
  gdName: string;
}

export function EnhancedDashboard({ fieldFixes, userRole }: EnhancedDashboardProps) {
  const [expandedFF, setExpandedFF] = useState<string | null>(null);
  const [expandedCountry, setExpandedCountry] = useState<{[key: string]: string | null}>({});
  const [selectedCountryVINs, setSelectedCountryVINs] = useState<{
    ffName: string;
    country: string;
    vins: VINDetail[];
  } | null>(null);
  const [showVINDialog, setShowVINDialog] = useState(false);

  // Mock VIN data for drilldown
  const mockVINs: VINDetail[] = [
    { vin: "JMFXXX123456789", status: "Completed", completedDate: "2024-12-15", claimStatus: "Submitted", gdName: "GD Germany Central" },
    { vin: "JMFXXX123456790", status: "Completed", completedDate: "2024-12-18", claimStatus: "Submitted", gdName: "GD Germany Central" },
    { vin: "JMFXXX123456791", status: "In Progress", claimStatus: "Pending", gdName: "GD Germany North" },
    { vin: "JMFXXX123456792", status: "Not Started", claimStatus: "Not Submitted", gdName: "GD Germany South" },
    { vin: "JMFXXX123456793", status: "Completed", completedDate: "2024-12-20", claimStatus: "Submitted", gdName: "GD Germany Central" },
  ];

  // Group field fixes by region and country
  const getGroupedData = () => {
    const grouped: {[key: string]: {[key: string]: FieldFix[]}} = {};
    
    fieldFixes.forEach(ff => {
      const region = ff.regionCenter || "Unknown";
      const country = ff.country;
      
      if (!grouped[region]) {
        grouped[region] = {};
      }
      if (!grouped[region][country]) {
        grouped[region][country] = [];
      }
      grouped[region][country].push(ff);
    });
    
    return grouped;
  };

  const handleViewVINs = (ffName: string, country: string) => {
    setSelectedCountryVINs({
      ffName,
      country,
      vins: mockVINs,
    });
    setShowVINDialog(true);
  };

  const groupedData = getGroupedData();

  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-2xl font-semibold">Enhanced Dashboard with Drilldowns</h2>
          <Button variant="outline">
            <Download className="h-4 w-4 mr-2" />
            Export Full Report
          </Button>
        </div>

        {/* E2E Drilldown Table */}
        <Card>
          <CardHeader>
            <CardTitle>Field Fix Progress - E2E Drilldown View</CardTitle>
            <p className="text-sm text-gray-500">
              Click to expand: Field Fix → Region/Country → VIN Level
            </p>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {fieldFixes.slice(0, 5).map((ff) => (
                <div key={ff.id} className="border rounded-lg">
                  {/* Level 1: Field Fix */}
                  <div
                    className="flex items-center justify-between p-4 cursor-pointer hover:bg-gray-50"
                    onClick={() => setExpandedFF(expandedFF === ff.id ? null : ff.id)}
                  >
                    <div className="flex items-center gap-3 flex-1">
                      {expandedFF === ff.id ? (
                        <ChevronDown className="h-5 w-5 text-gray-400" />
                      ) : (
                        <ChevronRight className="h-5 w-5 text-gray-400" />
                      )}
                      <div className="flex-1">
                        <div className="font-medium">{ff.name}</div>
                        <div className="text-sm text-gray-500">{ff.qmCode}</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-6">
                      <div className="text-right">
                        <div className="text-sm text-gray-500">Total VINs</div>
                        <div className="font-semibold">{ff.totalVINs}</div>
                      </div>
                      <div className="text-right">
                        <div className="text-sm text-gray-500">Completed</div>
                        <div className="font-semibold text-green-600">{ff.completedVINs}</div>
                      </div>
                      <div className="w-32">
                        <Progress value={(ff.completedVINs / ff.totalVINs) * 100} />
                        <div className="text-xs text-center mt-1">
                          {Math.round((ff.completedVINs / ff.totalVINs) * 100)}%
                        </div>
                      </div>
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
                    </div>
                  </div>

                  {/* Level 2: Region/Country Breakdown */}
                  {expandedFF === ff.id && (
                    <div className="border-t bg-gray-50 p-4">
                      <div className="space-y-3">
                        {Object.entries(groupedData).map(([region, countries]) => (
                          <div key={region}>
                            <div className="font-medium text-sm text-gray-700 mb-2">
                              {region}
                            </div>
                            {Object.entries(countries).map(([country, ffs]) => {
                              const countryFF = ffs.find(f => f.id === ff.id);
                              if (!countryFF) return null;
                              
                              const isExpanded = expandedCountry[ff.id] === country;
                              
                              return (
                                <div key={country} className="ml-8 mb-2">
                                  <div
                                    className="flex items-center justify-between p-3 bg-white rounded border cursor-pointer hover:border-blue-300"
                                    onClick={() => setExpandedCountry({
                                      ...expandedCountry,
                                      [ff.id]: isExpanded ? null : country
                                    })}
                                  >
                                    <div className="flex items-center gap-3 flex-1">
                                      {isExpanded ? (
                                        <ChevronDown className="h-4 w-4 text-gray-400" />
                                      ) : (
                                        <ChevronRight className="h-4 w-4 text-gray-400" />
                                      )}
                                      <span className="font-medium text-sm">{country}</span>
                                    </div>
                                    <div className="flex items-center gap-4">
                                      <div className="text-sm">
                                        <span className="text-gray-500">VINs: </span>
                                        <span className="font-medium">
                                          {countryFF.completedVINs}/{countryFF.totalVINs}
                                        </span>
                                      </div>
                                      <div className="w-24">
                                        <Progress value={(countryFF.completedVINs / countryFF.totalVINs) * 100} className="h-2" />
                                      </div>
                                      <Button
                                        variant="outline"
                                        size="sm"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleViewVINs(ff.name, country);
                                        }}
                                      >
                                        View VINs
                                      </Button>
                                    </div>
                                  </div>

                                  {/* Level 3: GD Level (if expanded) */}
                                  {isExpanded && (
                                    <div className="ml-8 mt-2 space-y-2">
                                      {["GD Germany Central", "GD Germany North", "GD Germany South"].map((gd) => (
                                        <div key={gd} className="flex items-center justify-between p-2 bg-blue-50 rounded text-sm">
                                          <span>{gd}</span>
                                          <div className="flex items-center gap-3">
                                            <span className="text-gray-600">VINs: 150/200</span>
                                            <Progress value={75} className="w-20 h-2" />
                                          </div>
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Completion Criteria Card */}
        <Card className="mt-6">
          <CardHeader>
            <CardTitle>Field Fix Closed Criteria</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="p-4 border rounded-lg">
                <div className="font-medium mb-2">Service Campaign</div>
                <ul className="text-sm text-gray-600 space-y-1">
                  <li>• 80% VIN completion</li>
                  <li>• 60% claim submission</li>
                  <li>• No critical VINs pending</li>
                </ul>
              </div>
              <div className="p-4 border rounded-lg">
                <div className="font-medium mb-2">Recall Campaign</div>
                <ul className="text-sm text-gray-600 space-y-1">
                  <li>• 100% VIN completion</li>
                  <li>• All claims submitted</li>
                  <li>• Legal compliance verified</li>
                </ul>
              </div>
              <div className="p-4 border rounded-lg">
                <div className="font-medium mb-2">Fix Before Registration</div>
                <ul className="text-sm text-gray-600 space-y-1">
                  <li>• 100% VIN completion</li>
                  <li>• Pre-delivery verification</li>
                  <li>• Documentation complete</li>
                </ul>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* VIN Details Dialog */}
      <Dialog open={showVINDialog} onOpenChange={setShowVINDialog}>
        <DialogContent className="max-w-5xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>VIN Details</DialogTitle>
            <DialogDescription>
              {selectedCountryVINs?.ffName} - {selectedCountryVINs?.country}
            </DialogDescription>
          </DialogHeader>

          <div className="overflow-x-auto">
            {selectedCountryVINs ? (
              <StandardVinTable
                rows={selectedCountryVINs.vins.map(
                  (vin): StandardVinRow => ({
                    type: "—",
                    vin: vin.vin,
                    productionDateDisplay: vin.completedDate
                      ? formatProductionDateDdMmYyyy(vin.completedDate)
                      : "—",
                    country: selectedCountryVINs.country || vin.gdName || "—",
                  }),
                )}
              />
            ) : null}
          </div>

          <div className="flex justify-between items-center pt-4 border-t">
            <div className="text-sm text-gray-500">
              Total: {selectedCountryVINs?.vins.length} VINs
            </div>
            <div className="flex gap-2">
              <Button variant="outline">
                <Download className="h-4 w-4 mr-2" />
                Export VIN List
              </Button>
              <Button onClick={() => setShowVINDialog(false)}>Close</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}