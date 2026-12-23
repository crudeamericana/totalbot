import { CreateBotForm } from "~/app/(app)/_components/create-bot-form";
import { Page, PageHeader } from "~/design-system/components/page";

export default function NewBotPage() {
  return (
    <Page width="narrow">
      <PageHeader title="Create your bot" />
      <CreateBotForm />
    </Page>
  );
}
