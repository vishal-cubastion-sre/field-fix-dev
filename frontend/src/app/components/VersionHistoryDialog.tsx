import { Dialog, DialogContent, DialogHeader, DialogTitle } from "./ui/dialog";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { ScrollArea } from "./ui/scroll-area";
import { Calendar, User, FileText, X } from "lucide-react";
import { Separator } from "./ui/separator";

interface VersionHistoryItem {
  /** Stable React key */
  id?: string;
  version: string;
  revisedBy: string;
  revisedDate: string;
  revisionRemarks: string;
  status: string;
  isOriginal?: boolean;
}

interface VersionHistoryDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  fieldFixName: string;
  versions: VersionHistoryItem[];
}

export function VersionHistoryDialog({
  open,
  onOpenChange,
  fieldFixName,
  versions,
}: VersionHistoryDialogProps) {
  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[80vh]">
        <DialogHeader>
          <div className="flex items-start justify-between">
            <div>
              <DialogTitle className="text-xl">Version History</DialogTitle>
              <p className="text-sm text-muted-foreground mt-1">{fieldFixName}</p>
            </div>
            <Button
              variant="ghost"
              size="icon"
              className="h-6 w-6"
              onClick={() => onOpenChange(false)}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </DialogHeader>

        <ScrollArea className="h-[500px] pr-4">
          <div className="space-y-4 mt-4">
            {versions.length === 0 ? (
              <div className="text-center py-12 text-muted-foreground">
                <FileText className="h-12 w-12 mx-auto mb-3 text-gray-300" />
                <p>No version history available</p>
              </div>
            ) : (
              <div className="relative">
                {/* Timeline line */}
                <div className="absolute left-5 top-0 bottom-0 w-0.5 bg-gray-200" />

                {versions.map((version, index) => {
                  // Newest-first list: index 0 is the live document revision
                  const isCurrent = index === 0;

                  return (
                    <div
                      key={version.id ?? `${version.version}-${index}`}
                      className="relative pl-12 pb-8 last:pb-0"
                    >
                      {/* Timeline dot */}
                      <div
                        className={`absolute left-3 top-1 h-5 w-5 rounded-full border-2 ${
                          isCurrent
                            ? 'bg-primary border-primary'
                            : 'bg-white border-gray-300'
                        }`}
                      >
                        {isCurrent && (
                          <div className="absolute inset-0 rounded-full bg-primary animate-ping opacity-20" />
                        )}
                      </div>

                      {/* Content */}
                      <div
                        className={`rounded-lg border p-4 ${
                          isCurrent
                            ? 'bg-blue-50 border-blue-200'
                            : 'bg-white border-gray-200'
                        }`}
                      >
                        <div className="flex items-start justify-between mb-3">
                          <div className="flex items-center gap-2">
                            <h3 className="font-semibold text-lg">
                              Version {version.version}
                            </h3>
                            {isCurrent && (
                              <Badge variant="default" className="text-xs">
                                Current
                              </Badge>
                            )}
                            {version.isOriginal && (
                              <Badge variant="outline" className="text-xs">
                                Original
                              </Badge>
                            )}
                          </div>
                          <Badge variant="outline" className="capitalize">
                            {version.status.replace(/_/g, ' ')}
                          </Badge>
                        </div>

                        <div className="space-y-2 text-sm">
                          <div className="flex items-center gap-2 text-muted-foreground">
                            <User className="h-4 w-4" />
                            <span>
                              {version.isOriginal
                                ? 'Created by'
                                : 'Revised by'}{' '}
                              <span className="font-medium text-foreground">
                                {version.revisedBy || 'System'}
                              </span>
                            </span>
                          </div>

                          <div className="flex items-center gap-2 text-muted-foreground">
                            <Calendar className="h-4 w-4" />
                            <span>{formatDate(version.revisedDate)}</span>
                          </div>

                          {version.revisionRemarks && (
                            <>
                              <Separator className="my-2" />
                              <div>
                                <p className="text-xs font-medium text-muted-foreground mb-1">
                                  Remarks:
                                </p>
                                <p className="text-sm text-foreground">
                                  {version.revisionRemarks}
                                </p>
                              </div>
                            </>
                          )}
                        </div>

                        {!version.isOriginal && (
                          <div className="mt-3 pt-3 border-t">
                            <Button variant="ghost" size="sm" className="h-8 text-xs">
                              <FileText className="h-3 w-3 mr-1" />
                              View this version
                            </Button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}
