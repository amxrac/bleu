import { useParams } from 'react-router';

export function AssetDetail() {
  const { mint } = useParams();
  return <h1>Asset {mint}</h1>;
}
