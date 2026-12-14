import { useNavigate } from 'react-router';
import { StatePanel } from '../components/StatePanel';

export function NotFound() {
  const navigate = useNavigate();
  return (
    <StatePanel kind="noMatch" title="Page not found" actionLabel="Back to screener" onAction={() => navigate('/')}>
      This page doesn't exist.
    </StatePanel>
  );
}
