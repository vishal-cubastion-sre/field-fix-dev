import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "./ui/card";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "./ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "./ui/table";
import { Badge } from "./ui/badge";
import {
  FileText,
  Download,
  Eye,
  RefreshCw,
  Upload,
  CheckCircle,
  FileCheck
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "./ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "./ui/select";
import { API_URL } from "../../lib/api";

interface Document {
  id: string;
  name: string;
  type: "QM" | "CS" | "RO" | "GD";
  generatedBy: string;
  generatedDate: string;
  version: string;
  status: "draft" | "signed" | "released";
  region?: string;
  country?: string;
}

export function DocumentCenter() {
  const [selectedDocument, setSelectedDocument] = useState<Document | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  const [selectedRegion, setSelectedRegion] = useState("all");
  const [selectedCountry, setSelectedCountry] = useState("all");

  const [documents] = useState<Document[]>([
    {
      id: "1",
      name: "Work Order - Brake System Update",
      type: "QM",
      generatedBy: "System Auto-generated",
      generatedDate: "2024-01-15",
      version: "v1.0",
      status: "signed",
    },
    {
      id: "2",
      name: "VIN List - Europe Region",
      type: "CS",
      generatedBy: "CS User",
      generatedDate: "2024-01-16",
      version: "v1.0",
      status: "released",
      region: "Europe Central",
    },
    {
      id: "3",
      name: "Technical Service Bulletin",
      type: "QM",
      generatedBy: "System Auto-generated",
      generatedDate: "2024-01-15",
      version: "v1.0",
      status: "signed",
    },
    {
      id: "4",
      name: "Parts Order - Germany",
      type: "CS",
      generatedBy: "CS User",
      generatedDate: "2024-01-17",
      version: "v1.0",
      status: "released",
      region: "Europe Central",
      country: "Germany",
    },
    {
      id: "5",
      name: "Installation Guide - RO",
      type: "RO",
      generatedBy: "RO User",
      generatedDate: "2024-01-18",
      version: "v1.0",
      status: "released",
      region: "Europe Central",
    },
  ]);

  const qmDocuments = [
    { name: "Work Order", template: "QM_WORK_ORDER", auto: true },
    { name: "Technical Service Bulletin", template: "QM_TSB", auto: true },
    { name: "Parts List", template: "QM_PARTS_LIST", auto: true },
    { name: "Safety Notice", template: "QM_SAFETY", auto: false },
    { name: "Installation Instructions", template: "QM_INSTALL", auto: true },
  ];

  const csDocuments = [
    { name: "VIN List by Region", template: "CS_VIN_REGION", auto: true },
    { name: "VIN List by Country", template: "CS_VIN_COUNTRY", auto: true },
    { name: "Parts Order Form", template: "CS_PARTS_ORDER", auto: true },
    { name: "Market Release Notice", template: "CS_RELEASE", auto: false },
  ];

  const handleDownloadTemplate = (templateName: string) => {
    window.open(`${API_URL}/api/documents/templates/${templateName}`, '_blank');
  };

  const handleDownloadDocument = (doc: Document) => {
    // For demo purposes, we'll download the template associated with the type
    // In a real app, this would point to the specific generated file ID
    let templateMap: Record<string, string> = {
      "QM": "QM_WORK_ORDER",
      "CS": "CS_VIN_REGION",
      "RO": "QM_WORK_ORDER", // fallback
      "GD": "QM_WORK_ORDER" // fallback
    };

    // Heuristic map based on document name or type
    if (doc.type === "CS" && doc.name.includes("VIN")) {
      templateMap["CS"] = "CS_VIN_REGION";
    } else if (doc.type === "QM" && doc.name.includes("Work Order")) {
      templateMap["QM"] = "QM_WORK_ORDER";
    }

    const template = templateMap[doc.type] || "QM_WORK_ORDER";
    handleDownloadTemplate(template);
  };

  const filteredDocuments = documents.filter(doc => {
    if (selectedRegion !== "all" && doc.region !== selectedRegion) return false;
    if (selectedCountry !== "all" && doc.country !== selectedCountry) return false;
    return true;
  });

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-semibold mb-4">Document Center</h2>

        <Tabs defaultValue="qm">
          <TabsList>
            <TabsTrigger value="qm">QM Documents</TabsTrigger>
            <TabsTrigger value="cs">CS Documents</TabsTrigger>
            <TabsTrigger value="generated">Generated Documents</TabsTrigger>
            <TabsTrigger value="templates">Templates</TabsTrigger>
          </TabsList>

          {/* QM Documents */}
          <TabsContent value="qm" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle>QM Auto-Generated Documents</CardTitle>
                <p className="text-sm text-gray-500">
                  These documents are automatically generated based on field fix data
                </p>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  {qmDocuments.map((doc, index) => (
                    <div key={index} className="flex items-center justify-between p-4 border rounded-lg">
                      <div className="flex items-center gap-4">
                        <FileText className="h-8 w-8 text-blue-600" />
                        <div>
                          <div className="font-medium">{doc.name}</div>
                          <div className="text-sm text-gray-500">
                            Template: {doc.template}
                            {doc.auto && (
                              <Badge variant="secondary" className="ml-2">Auto-generated</Badge>
                            )}
                          </div>
                        </div>
                      </div>
                      <div className="flex gap-2">
                        <Button variant="outline" size="sm">
                          <Eye className="h-4 w-4 mr-2" />
                          Preview
                        </Button>
                        <Button variant="outline" size="sm">
                          <RefreshCw className="h-4 w-4 mr-2" />
                          Regenerate
                        </Button>
                        <Button size="sm" onClick={() => handleDownloadTemplate(doc.template)}>
                          <Download className="h-4 w-4 mr-2" />
                          Download
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="mt-6 p-4 bg-blue-50 rounded-lg">
                  <div className="flex items-start gap-3">
                    <FileCheck className="h-5 w-5 text-blue-600 mt-0.5" />
                    <div>
                      <div className="font-medium text-blue-900">Document Signature</div>
                      <div className="text-sm text-blue-700 mt-1">
                        Click "Sign Documents" to digitally sign all QM documents for this field fix
                      </div>
                      <Button className="mt-3" size="sm">
                        <CheckCircle className="h-4 w-4 mr-2" />
                        Sign All QM Documents
                      </Button>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* CS Documents */}
          <TabsContent value="cs" className="space-y-4">
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <div>
                    <CardTitle>CS Region-wise Documents</CardTitle>
                    <p className="text-sm text-gray-500">
                      Documents segregated by region and country
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <Select value={selectedRegion} onValueChange={setSelectedRegion}>
                      <SelectTrigger className="w-48">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Regions</SelectItem>
                        <SelectItem value="Europe Central">Europe Central</SelectItem>
                        <SelectItem value="Asia Pacific">Asia Pacific</SelectItem>
                        <SelectItem value="North America">North America</SelectItem>
                      </SelectContent>
                    </Select>
                    <Select value={selectedCountry} onValueChange={setSelectedCountry}>
                      <SelectTrigger className="w-48">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Countries</SelectItem>
                        <SelectItem value="Germany">Germany</SelectItem>
                        <SelectItem value="France">France</SelectItem>
                        <SelectItem value="Japan">Japan</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  {csDocuments.map((doc, index) => (
                    <div key={index} className="flex items-center justify-between p-4 border rounded-lg">
                      <div className="flex items-center gap-4">
                        <FileText className="h-8 w-8 text-green-600" />
                        <div>
                          <div className="font-medium">{doc.name}</div>
                          <div className="text-sm text-gray-500">
                            Template: {doc.template}
                            {doc.auto && (
                              <Badge variant="secondary" className="ml-2">Auto-generated</Badge>
                            )}
                          </div>
                        </div>
                      </div>
                      <div className="flex gap-2">
                        <Button variant="outline" size="sm">
                          <Eye className="h-4 w-4 mr-2" />
                          Preview
                        </Button>
                        <Button variant="outline" size="sm">
                          <RefreshCw className="h-4 w-4 mr-2" />
                          Regenerate
                        </Button>
                        <Button size="sm" onClick={() => handleDownloadTemplate(doc.template)}>
                          <Download className="h-4 w-4 mr-2" />
                          Download Pack
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="mt-6 grid grid-cols-1 md:grid-cols-3 gap-4">
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-sm">Europe Central Pack</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <div className="text-2xl font-bold">3</div>
                      <div className="text-sm text-gray-500">Documents ready</div>
                      <Button variant="outline" size="sm" className="w-full mt-3" onClick={() => handleDownloadTemplate("CS_VIN_REGION")}>
                        <Download className="h-4 w-4 mr-2" />
                        Download All
                      </Button>
                    </CardContent>
                  </Card>

                  <Card>
                    <CardHeader>
                      <CardTitle className="text-sm">Asia Pacific Pack</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <div className="text-2xl font-bold">2</div>
                      <div className="text-sm text-gray-500">Documents ready</div>
                      <Button variant="outline" size="sm" className="w-full mt-3" onClick={() => handleDownloadTemplate("CS_VIN_REGION")}>
                        <Download className="h-4 w-4 mr-2" />
                        Download All
                      </Button>
                    </CardContent>
                  </Card>

                  <Card>
                    <CardHeader>
                      <CardTitle className="text-sm">North America Pack</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <div className="text-2xl font-bold">3</div>
                      <div className="text-sm text-gray-500">Documents ready</div>
                      <Button variant="outline" size="sm" className="w-full mt-3" onClick={() => handleDownloadTemplate("CS_VIN_REGION")}>
                        <Download className="h-4 w-4 mr-2" />
                        Download All
                      </Button>
                    </CardContent>
                  </Card>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* Generated Documents List */}
          <TabsContent value="generated" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle>All Generated Documents</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="overflow-x-auto">
                  <Table variant="data">
                    <TableHeader>
                      <TableRow>
                        <TableHead>Document Name</TableHead>
                        <TableHead>Type</TableHead>
                        <TableHead>Generated By</TableHead>
                        <TableHead>Date</TableHead>
                        <TableHead>Version</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Region/Country</TableHead>
                        <TableHead>Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredDocuments.map((doc) => (
                        <TableRow key={doc.id}>
                          <TableCell className="font-medium">{doc.name}</TableCell>
                          <TableCell>
                            <Badge>{doc.type}</Badge>
                          </TableCell>
                          <TableCell>{doc.generatedBy}</TableCell>
                          <TableCell>{doc.generatedDate}</TableCell>
                          <TableCell>{doc.version}</TableCell>
                          <TableCell>
                            <Badge
                              variant={doc.status === "signed" ? "default" : "secondary"}
                            >
                              {doc.status}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            {doc.region && <div>{doc.region}</div>}
                            {doc.country && <div className="text-sm text-gray-500">{doc.country}</div>}
                            {!doc.region && !doc.country && "-"}
                          </TableCell>
                          <TableCell>
                            <div className="flex gap-1">
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => {
                                  setSelectedDocument(doc);
                                  setShowPreview(true);
                                }}
                              >
                                <Eye className="h-4 w-4" />
                              </Button>
                              <Button variant="ghost" size="sm" onClick={() => handleDownloadDocument(doc)}>
                                <Download className="h-4 w-4" />
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* Templates Management */}
          <TabsContent value="templates" className="space-y-4">
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle>Document Templates</CardTitle>
                  <Button>
                    <Upload className="h-4 w-4 mr-2" />
                    Upload Template
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                <div className="space-y-3">
                  {[...qmDocuments, ...csDocuments].map((template, index) => (
                    <div key={index} className="flex items-center justify-between p-3 border rounded">
                      <div>
                        <div className="font-medium">{template.name}</div>
                        <div className="text-sm text-gray-500">{template.template}</div>
                      </div>
                      <div className="flex gap-2">
                        <Button variant="outline" size="sm">Edit</Button>
                        <Button variant="outline" size="sm" onClick={() => handleDownloadTemplate(template.template)}>
                          <Download className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>

      {/* Document Preview Dialog */}
      <Dialog open={showPreview} onOpenChange={setShowPreview}>
        <DialogContent className="max-w-4xl max-h-[90vh]">
          <DialogHeader>
            <DialogTitle>{selectedDocument?.name}</DialogTitle>
            <DialogDescription>
              Version {selectedDocument?.version} • Generated on {selectedDocument?.generatedDate}
            </DialogDescription>
          </DialogHeader>

          <div className="border rounded-lg p-8 bg-gray-50 min-h-[400px]">
            <div className="text-center text-gray-500">
              Document preview would be displayed here
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setShowPreview(false)}>
              Close
            </Button>
            <Button>
              <Download className="h-4 w-4 mr-2" />
              Download
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}