import { useLocation, useNavigate } from "react-router";
import { reportLink } from "./reportLink";

export function useReportNavigate() {
  const navigate = useNavigate();
  const { search } = useLocation();
  return (path: string) => navigate(reportLink(path, search));
}
