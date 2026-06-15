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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "./ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "./ui/tabs";
import { Plus, Edit, Trash2, Database, FileText, Users2, Globe2 } from "lucide-react";
import { Link } from "react-router-dom";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "./ui/dialog";
import { masterService } from "../../services/masterService";
import { useEffect } from "react";

interface MasterData {
  id: string;
  type: string;
  value: string;
}

export function MasterManagement() {
  const [selectedMasterType, setSelectedMasterType] = useState("region");
  const [showAddDialog, setShowAddDialog] = useState(false);
  const [showEditDialog, setShowEditDialog] = useState(false);
  const [selectedItem, setSelectedItem] = useState<MasterData | null>(null);
  const [newValue, setNewValue] = useState("");

  const [regionCenters, setRegionCenters] = useState<any[]>([]);
  const [countries, setCountries] = useState<any[]>([]);

  useEffect(() => {
    masterService.getAll('regioncenter', { isActive: true }).then(setRegionCenters).catch(() => setRegionCenters([]));
    masterService.getAll('countries', { isActive: true }).then(setCountries).catch(() => setCountries([]));
  }, []);

  const [masterData] = useState<MasterData[]>([
    { id: "1", type: "region", value: "Europe" },
    { id: "2", type: "region", value: "Asia Pacific" },
    { id: "3", type: "region", value: "North America" },
    { id: "4", type: "regionCenter", value: "Europe Central" },
    { id: "5", type: "regionCenter", value: "Europe West" },
    { id: "6", type: "regionCenter", value: "Asia Pacific" },
    { id: "7", type: "country", value: "Germany" },
    { id: "8", type: "country", value: "France" },
    { id: "9", type: "country", value: "Japan" },
    { id: "10", type: "country", value: "USA" },
    { id: "11", type: "model", value: "Truck" },
    { id: "12", type: "model", value: "Bus" },
    { id: "13", type: "campaignType", value: "Service Campaign" },
    { id: "14", type: "campaignType", value: "Recall Campaign" },
    { id: "15", type: "campaignType", value: "Fix Before Registration" },
    { id: "16", type: "aggregate", value: "Brake System" },
    { id: "17", type: "aggregate", value: "Engine" },
    { id: "18", type: "aggregate", value: "Transmission" },
    { id: "19", type: "subAggregate", value: "ABS Module" },
    { id: "20", type: "subAggregate", value: "ECU" },
  ]);

  const getMasterTypeLabel = (type: string) => {
    const labels: Record<string, string> = {
      region: "Region",
      regionCenter: "Regional Office",
      country: "Country",
      model: "Model",
      campaignType: "Campaign Type",
      aggregate: "Aggregate",
      subAggregate: "Sub Aggregate",
    };
    return labels[type] || type;
  };

  const filteredData = masterData.filter(item => item.type === selectedMasterType);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-semibold">Master Model Management</h2>
      </div>

      <Tabs defaultValue="master" className="space-y-4">
        <TabsList>
          <TabsTrigger value="master">Manage Master</TabsTrigger>
          <TabsTrigger value="mapping">Country Mapping</TabsTrigger>
          <TabsTrigger value="migration">Data Migration</TabsTrigger>
          <TabsTrigger value="docgen">Document Generation</TabsTrigger>
        </TabsList>

        <TabsContent value="master" className="space-y-4">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle>Master Data</CardTitle>
                <div className="flex gap-2">
                  <Select value={selectedMasterType} onValueChange={setSelectedMasterType}>
                    <SelectTrigger className="w-64">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="region">Region</SelectItem>
                      <SelectItem value="regionCenter">Regional Office</SelectItem>
                      <SelectItem value="country">Country</SelectItem>
                      <SelectItem value="model">Model</SelectItem>
                      <SelectItem value="campaignType">Campaign Type</SelectItem>
                      <SelectItem value="aggregate">Aggregate</SelectItem>
                      <SelectItem value="subAggregate">Sub Aggregate</SelectItem>
                    </SelectContent>
                  </Select>
                  <Button onClick={() => setShowAddDialog(true)}>
                    <Plus className="h-4 w-4 mr-2" />
                    Add {getMasterTypeLabel(selectedMasterType)}
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <Table variant="data">
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-20">ID</TableHead>
                      <TableHead>Master Type</TableHead>
                      <TableHead>Value</TableHead>
                      <TableHead className="w-32">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredData.map((item) => (
                      <TableRow key={item.id}>
                        <TableCell>{item.id}</TableCell>
                        <TableCell>{getMasterTypeLabel(item.type)}</TableCell>
                        <TableCell className="font-medium">{item.value}</TableCell>
                        <TableCell>
                          <div className="flex gap-1">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setSelectedItem(item);
                                setNewValue(item.value);
                                setShowEditDialog(true);
                              }}
                            >
                              <Edit className="h-4 w-4" />
                            </Button>
                            <Button variant="ghost" size="sm">
                              <Trash2 className="h-4 w-4 text-red-600" />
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

        <TabsContent value="mapping" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Country Mapping</CardTitle>
              <p className="text-sm text-gray-500">
                Map countries to regional offices
              </p>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="roMapping">Regional Office</Label>
                  <Select>
                    <SelectTrigger id="roMapping">
                      <SelectValue placeholder="Select Regional Office" />
                    </SelectTrigger>
                    <SelectContent>
                      {regionCenters.map((rc) => (
                          <SelectItem key={rc.id} value={String(rc.id)}>{rc.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label htmlFor="countryMapping">Country</Label>
                  <Select>
                    <SelectTrigger id="countryMapping">
                      <SelectValue placeholder="Select country" />
                    </SelectTrigger>
                    <SelectContent>
                      {countries.map((c) => (
                          <SelectItem key={c.id} value={String(c.id)}>{c.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <Button>Create Mapping</Button>

              <div className="mt-6">
                <h4 className="font-medium mb-3">Existing Mappings</h4>
                <div className="space-y-2">
                  <div className="flex items-center justify-between p-3 border rounded-lg">
                    <div>
                      <span className="font-medium">Germany</span>
                      <span className="text-gray-500 mx-2">→</span>
                      <span>Europe Central</span>
                    </div>
                    <Button variant="ghost" size="sm">
                      <Trash2 className="h-4 w-4 text-red-600" />
                    </Button>
                  </div>
                  <div className="flex items-center justify-between p-3 border rounded-lg">
                    <div>
                      <span className="font-medium">France</span>
                      <span className="text-gray-500 mx-2">→</span>
                      <span>Europe West</span>
                    </div>
                    <Button variant="ghost" size="sm">
                      <Trash2 className="h-4 w-4 text-red-600" />
                    </Button>
                  </div>
                  <div className="flex items-center justify-between p-3 border rounded-lg">
                    <div>
                      <span className="font-medium">Japan</span>
                      <span className="text-gray-500 mx-2">→</span>
                      <span>Asia Pacific</span>
                    </div>
                    <Button variant="ghost" size="sm">
                      <Trash2 className="h-4 w-4 text-red-600" />
                    </Button>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="docgen" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Document Generation Configuration</CardTitle>
              <p className="text-sm text-gray-500">
                Configure templates, recipient lists and WSC market buckets used to generate field-fix documents.
              </p>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <Link
                  to="/admin/templates"
                  className="group rounded-lg border border-slate-200 bg-white p-4 transition hover:border-blue-300 hover:shadow-sm"
                >
                  <div className="flex items-center gap-2 text-blue-600 group-hover:text-blue-700">
                    <FileText className="h-5 w-5" />
                    <span className="font-semibold">Template Master</span>
                  </div>
                  <p className="mt-2 text-sm text-slate-600">
                    Manage DOCX/XLSX templates per flow, document type and region. Upload, version, activate.
                  </p>
                </Link>

                <Link
                  to="/admin/notification-recipients"
                  className="group rounded-lg border border-slate-200 bg-white p-4 transition hover:border-emerald-300 hover:shadow-sm"
                >
                  <div className="flex items-center gap-2 text-emerald-600 group-hover:text-emerald-700">
                    <Users2 className="h-5 w-5" />
                    <span className="font-semibold">Notification Recipients</span>
                  </div>
                  <p className="mt-2 text-sm text-slate-600">
                    Configure CS cover-letter recipients (TO/CC/BCC) and cascade addresses per region.
                  </p>
                </Link>

                <Link
                  to="/admin/wsc-buckets"
                  className="group rounded-lg border border-slate-200 bg-white p-4 transition hover:border-amber-300 hover:shadow-sm"
                >
                  <div className="flex items-center gap-2 text-amber-600 group-hover:text-amber-700">
                    <Globe2 className="h-5 w-5" />
                    <span className="font-semibold">WSC Market Buckets</span>
                  </div>
                  <p className="mt-2 text-sm text-slate-600">
                    Group countries into WSC buckets for QM work-order generation.
                  </p>
                </Link>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="migration" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Data Migration</CardTitle>
              <p className="text-sm text-gray-500">
                Migrate Field Fix data from FFP 1.0 to FFP 2.0
              </p>
            </CardHeader>
            <CardContent className="space-y-6">
              <div>
                <h4 className="font-medium mb-3">Migrate by Unique ID</h4>
                <div className="flex gap-4">
                  <div className="flex-1">
                    <Label htmlFor="uniqueId">Unique ID</Label>
                    <Input id="uniqueId" placeholder="Enter unique ID" />
                  </div>
                  <div className="flex-1">
                    <Label htmlFor="tableName">Table Name</Label>
                    <Select>
                      <SelectTrigger id="tableName">
                        <SelectValue placeholder="Select table" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="field_fix">Field Fix</SelectItem>
                        <SelectItem value="vin_data">VIN Data</SelectItem>
                        <SelectItem value="parts">Parts</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <Button className="mt-6">
                    <Database className="h-4 w-4 mr-2" />
                    Migrate
                  </Button>
                </div>
              </div>

              <div>
                <h4 className="font-medium mb-3">Migrate by Maximum Rows</h4>
                <div className="flex gap-4">
                  <div className="flex-1">
                    <Label htmlFor="maxRows">Number of Rows</Label>
                    <Input id="maxRows" type="number" placeholder="e.g., 5" />
                  </div>
                  <Button className="mt-6">
                    <Database className="h-4 w-4 mr-2" />
                    Migrate Rows
                  </Button>
                </div>
              </div>

              <div>
                <h4 className="font-medium mb-3">Delete Migrated Data</h4>
                <div className="flex gap-4">
                  <div className="flex-1">
                    <Label htmlFor="deleteId">Unique ID</Label>
                    <Input id="deleteId" placeholder="Enter unique ID to delete" />
                  </div>
                  <Button variant="destructive" className="mt-6">
                    <Trash2 className="h-4 w-4 mr-2" />
                    Delete
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Add Dialog */}
      <Dialog open={showAddDialog} onOpenChange={setShowAddDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add {getMasterTypeLabel(selectedMasterType)}</DialogTitle>
            <DialogDescription>
              Create a new {getMasterTypeLabel(selectedMasterType).toLowerCase()} entry
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div>
              <Label htmlFor="newValue">Value *</Label>
              <Input
                id="newValue"
                value={newValue}
                onChange={(e) => setNewValue(e.target.value)}
                placeholder={`Enter ${getMasterTypeLabel(selectedMasterType).toLowerCase()}`}
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => {
              setShowAddDialog(false);
              setNewValue("");
            }}>
              Cancel
            </Button>
            <Button onClick={() => {
              setShowAddDialog(false);
              setNewValue("");
            }}>
              Add
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Dialog */}
      <Dialog open={showEditDialog} onOpenChange={setShowEditDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit {getMasterTypeLabel(selectedMasterType)}</DialogTitle>
            <DialogDescription>
              Update the {getMasterTypeLabel(selectedMasterType).toLowerCase()} value
            </DialogDescription>
          </DialogHeader>

          {selectedItem && (
            <div className="space-y-4">
              <div>
                <Label htmlFor="editValue">Value *</Label>
                <Input
                  id="editValue"
                  value={newValue}
                  onChange={(e) => setNewValue(e.target.value)}
                />
              </div>
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => {
              setShowEditDialog(false);
              setSelectedItem(null);
              setNewValue("");
            }}>
              Cancel
            </Button>
            <Button onClick={() => {
              setShowEditDialog(false);
              setSelectedItem(null);
              setNewValue("");
            }}>
              Save Changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
