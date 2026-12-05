# Run only with ALL AlgoTrace servers stopped. Never touches database containers.
$ids = @(docker ps -aq --filter 'label=io.algotrace.execution=true')
if ($LASTEXITCODE -ne 0) { throw 'Docker listing failed' }
if ($ids.Count -gt 0) {
    docker ps -a --filter 'label=io.algotrace.execution=true'
    if ((Read-Host 'Confirm all AlgoTrace servers are stopped; remove listed containers? Type YES') -ceq 'YES') { docker rm -f $ids }
}
