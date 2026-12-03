import { IconApps } from '@tabler/icons-react';
import { AppBreadcrumb, Badge, cn, PageContainer, PageHeader, ScrollArea } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { CATALOG, type CatalogModule, type CatalogPlugin } from './catalog.ts';

const ModuleLink = ({ module }: { module: CatalogModule }) => {
  const { t } = useTranslation('retail');
  const label = t(module.key, module.label);

  if (!module.path)
    return (
      <li className="flex items-center justify-between gap-2 py-1 text-xs text-muted-foreground">
        {label}
        <span className="text-xs">{t('soon', 'Soon')}</span>
      </li>
    );

  return (
    <li>
      <Link
        to={module.path}
        className="block rounded py-1 text-xs font-medium text-foreground hover:text-primary"
      >
        {label}
      </Link>
    </li>
  );
};

const PluginCard = ({ plugin }: { plugin: CatalogPlugin }) => {
  const { t } = useTranslation('retail');
  const live = plugin.modules.some((module) => module.path);
  const Icon = plugin.icon;

  return (
    <section
      className={cn(
        'flex flex-col gap-3 rounded-lg border bg-background p-4',
        !live && 'opacity-60',
      )}
    >
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        <span className="flex size-7 items-center justify-center rounded-md bg-accent text-primary">
          <Icon className="size-4" />
        </span>
        {t(plugin.key, plugin.label)}
        {plugin.phase && (
          <Badge variant={plugin.phase === 1 ? 'info' : 'muted'} className="ml-auto">
            {t('phase', 'Phase {{phase}}', { phase: plugin.phase })}
          </Badge>
        )}
      </h3>
      <ul className="flex flex-col">
        {plugin.modules.map((module) => (
          <ModuleLink key={module.key} module={module} />
        ))}
      </ul>
    </section>
  );
};

export const HomePage = () => {
  const { t } = useTranslation('retail');

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <AppBreadcrumb items={[{ label: t('all-modules', 'All modules'), icon: IconApps }]} />
        </PageHeader.Start>
      </PageHeader>
      <ScrollArea className="flex-1">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 p-6">
          {CATALOG.map((group) => (
            <div key={group.key} className="flex flex-col gap-3">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {t(group.key, group.label)}
              </h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {group.plugins.map((plugin) => (
                  <PluginCard key={plugin.key} plugin={plugin} />
                ))}
              </div>
            </div>
          ))}
        </div>
      </ScrollArea>
    </PageContainer>
  );
};
