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
import { Plus, Edit, Trash2, UserPlus, Mail } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "./ui/dialog";
import { Switch } from "./ui/switch";

interface User {
  id: string;
  username: string;
  personName: string;
  email: string;
  mobile: string;
  role: string;
  active: boolean;
}

export function UserManagement() {
  const [selectedRole, setSelectedRole] = useState("all");
  const [showAddUserDialog, setShowAddUserDialog] = useState(false);
  const [showEditUserDialog, setShowEditUserDialog] = useState(false);
  const [selectedUser, setSelectedUser] = useState<User | null>(null);

  const [users] = useState<User[]>([
    {
      id: "1",
      username: "jdoe",
      personName: "John Doe",
      email: "john.doe@example.com",
      mobile: "+1-555-0101",
      role: "creator",
      active: true,
    },
    {
      id: "2",
      username: "asmith",
      personName: "Alice Smith",
      email: "alice.smith@example.com",
      mobile: "+1-555-0102",
      role: "approver",
      active: true,
    },
    {
      id: "3",
      username: "bwilson",
      personName: "Bob Wilson",
      email: "bob.wilson@example.com",
      mobile: "+1-555-0103",
      role: "cshq",
      active: true,
    },
    {
      id: "4",
      username: "mjohnson",
      personName: "Mary Johnson",
      email: "mary.johnson@example.com",
      mobile: "+1-555-0104",
      role: "gd",
      active: false,
    },
  ]);

  const filteredUsers = selectedRole === "all" 
    ? users 
    : users.filter(u => u.role === selectedRole);

  const getRoleName = (role: string) => {
    const roleMap: Record<string, string> = {
      creator: "Field Fix Creator",
      approver: "Approver",
      cshq: "CSHQ User",
      gd: "GD User",
      rc: "RO User",
      admin: "Super Admin",
    };
    return roleMap[role] || role;
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-semibold">User Management</h2>
        <Button onClick={() => setShowAddUserDialog(true)}>
          <UserPlus className="h-4 w-4 mr-2" />
          Add New User
        </Button>
      </div>

      <Tabs defaultValue="active">
        <TabsList>
          <TabsTrigger value="active">Active Users</TabsTrigger>
          <TabsTrigger value="deactivated">Deactivated Users</TabsTrigger>
          <TabsTrigger value="roles">Manage Roles</TabsTrigger>
        </TabsList>

        <TabsContent value="active" className="space-y-4">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle>Active Users</CardTitle>
                <Select value={selectedRole} onValueChange={setSelectedRole}>
                  <SelectTrigger className="w-48">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Roles</SelectItem>
                    <SelectItem value="creator">Field Fix Creator</SelectItem>
                    <SelectItem value="approver">Approver</SelectItem>
                    <SelectItem value="cshq">CSHQ User</SelectItem>
                    <SelectItem value="gd">GD User</SelectItem>
                    <SelectItem value="ro">RO User</SelectItem>
                    <SelectItem value="admin">Super Admin</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <Table variant="data">
                  <TableHeader>
                    <TableRow>
                      <TableHead>Username</TableHead>
                      <TableHead>Person Name</TableHead>
                      <TableHead>Email ID</TableHead>
                      <TableHead>Mobile Number</TableHead>
                      <TableHead>Role</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredUsers.filter(u => u.active).map((user) => (
                      <TableRow key={user.id}>
                        <TableCell className="font-medium">{user.username}</TableCell>
                        <TableCell>{user.personName}</TableCell>
                        <TableCell>{user.email}</TableCell>
                        <TableCell>{user.mobile}</TableCell>
                        <TableCell>{getRoleName(user.role)}</TableCell>
                        <TableCell>
                          <Switch checked={user.active} />
                        </TableCell>
                        <TableCell>
                          <div className="flex gap-1">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setSelectedUser(user);
                                setShowEditUserDialog(true);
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

        <TabsContent value="deactivated" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Deactivated Users</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <Table variant="data">
                  <TableHeader>
                    <TableRow>
                      <TableHead>Username</TableHead>
                      <TableHead>Person Name</TableHead>
                      <TableHead>Email ID</TableHead>
                      <TableHead>Role</TableHead>
                      <TableHead>Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {users.filter(u => !u.active).map((user) => (
                      <TableRow key={user.id}>
                        <TableCell className="font-medium">{user.username}</TableCell>
                        <TableCell>{user.personName}</TableCell>
                        <TableCell>{user.email}</TableCell>
                        <TableCell>{getRoleName(user.role)}</TableCell>
                        <TableCell>
                          <Button variant="outline" size="sm">
                            Reactivate
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="roles" className="space-y-4">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle>Manage Roles</CardTitle>
                <Button variant="outline">
                  <Plus className="h-4 w-4 mr-2" />
                  Add Role
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                {["creator", "approver", "cshq", "gd", "ro", "admin"].map((role) => (
                  <Card key={role}>
                    <CardHeader>
                      <div className="flex items-center justify-between">
                        <CardTitle className="text-base">{getRoleName(role)}</CardTitle>
                        <Button variant="outline" size="sm">
                          Edit Permissions
                        </Button>
                      </div>
                    </CardHeader>
                    <CardContent>
                      <div className="grid grid-cols-2 md:grid-cols-3 gap-2 text-sm">
                        <div className="flex items-center gap-2">
                          <Switch checked={true} />
                          <span>Dashboard</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Switch checked={role !== "gd"} />
                          <span>Create Field Fix</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Switch checked={true} />
                          <span>View Field Fixes</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Switch checked={role === "admin"} />
                          <span>User Management</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Switch checked={["approver", "cshq", "admin"].includes(role)} />
                          <span>Approve Field Fix</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Switch checked={["gd", "ro"].includes(role)} />
                          <span>Update Progress</span>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Add User Dialog */}
      <Dialog open={showAddUserDialog} onOpenChange={setShowAddUserDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add New User</DialogTitle>
            <DialogDescription>Create a new user account</DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div>
              <Label htmlFor="username">Username *</Label>
              <Input id="username" placeholder="Enter username" />
            </div>

            <div>
              <Label htmlFor="personName">Person Name *</Label>
              <Input id="personName" placeholder="Enter full name" />
            </div>

            <div>
              <Label htmlFor="email">Email ID *</Label>
              <Input id="email" type="email" placeholder="user@example.com" />
            </div>

            <div>
              <Label htmlFor="mobile">Mobile Number</Label>
              <Input id="mobile" placeholder="+1-555-0000" />
            </div>

            <div>
              <Label htmlFor="roleSelect">Role *</Label>
              <Select>
                <SelectTrigger id="roleSelect">
                  <SelectValue placeholder="Select role" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="creator">Field Fix Creator</SelectItem>
                  <SelectItem value="approver">Approver</SelectItem>
                  <SelectItem value="cshq">CSHQ User</SelectItem>
                  <SelectItem value="gd">GD User</SelectItem>
                  <SelectItem value="ro">RO User</SelectItem>
                  <SelectItem value="admin">Super Admin</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setShowAddUserDialog(false)}>
              Cancel
            </Button>
            <Button onClick={() => setShowAddUserDialog(false)}>
              <Mail className="h-4 w-4 mr-2" />
              Send Activation Email
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit User Dialog */}
      <Dialog open={showEditUserDialog} onOpenChange={setShowEditUserDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit User</DialogTitle>
            <DialogDescription>Update user information</DialogDescription>
          </DialogHeader>

          {selectedUser && (
            <div className="space-y-4">
              <div>
                <Label htmlFor="editUsername">Username</Label>
                <Input id="editUsername" value={selectedUser.username} disabled />
              </div>

              <div>
                <Label htmlFor="editPersonName">Person Name</Label>
                <Input id="editPersonName" defaultValue={selectedUser.personName} />
              </div>

              <div>
                <Label htmlFor="editEmail">Email ID</Label>
                <Input id="editEmail" type="email" defaultValue={selectedUser.email} />
              </div>

              <div>
                <Label htmlFor="editMobile">Mobile Number</Label>
                <Input id="editMobile" defaultValue={selectedUser.mobile} />
              </div>
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setShowEditUserDialog(false)}>
              Cancel
            </Button>
            <Button onClick={() => setShowEditUserDialog(false)}>Save Changes</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
