const OWN_BLOCK = /^(?:interceptor-(.+)|(.+)-(?:command|slot|tab))$/;

const _isFolder = (folder: string, name: string): boolean =>
  folder === name || folder.endsWith(`-${name}`);

export const isOwnBlock = (name: string, folder: string): boolean => {
  const [, interceptor, part] = name.match(OWN_BLOCK) ?? [];
  const owner = interceptor ?? part;
  return (
    owner !== undefined && [owner, name].some((own) => _isFolder(folder, own))
  );
};
