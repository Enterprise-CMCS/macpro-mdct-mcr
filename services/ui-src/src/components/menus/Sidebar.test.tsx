import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
// components
import { Sidebar } from "components";
// utils
import {
  mockMcparReportStore,
  mockStateUserStore,
  RouterWrappedComponent,
} from "utils/testing/setupJest";
import { useStore } from "utils";
import { testA11yAct } from "utils/testing/commonTests";

jest.mock("utils/state/useStore");
const mockedUseStore = useStore as jest.MockedFunction<typeof useStore>;
mockedUseStore.mockReturnValue({
  ...mockStateUserStore,
  ...mockMcparReportStore,
});

jest.mock("utils/reports/routing", () => ({
  isReportFormPage: jest.fn(() => true),
}));

const sidebarComponent = (
  <RouterWrappedComponent>
    <Sidebar isHidden={false} />
  </RouterWrappedComponent>
);

const sidebarComponentHidden = (
  <RouterWrappedComponent>
    <Sidebar isHidden={true} />
  </RouterWrappedComponent>
);

describe("<Sidebar />", () => {
  describe("renders", () => {
    beforeEach(() => {
      render(sidebarComponent);
    });

    test("Sidebar menu is visible", () => {
      expect(
        screen.getByText(mockMcparReportStore.report!.formTemplate.name)
      ).toBeVisible();
    });

    test("Sidebar button click opens and closes sidebar", async () => {
      // note: tests sidebar nav at non-desktop size, so it is closed to start
      const sidebarNav = screen.getByRole("navigation");
      await waitFor(() => {
        expect(sidebarNav).toHaveClass("closed");
      });

      const sidebarButton = screen.getByLabelText("Sidebar");
      await waitFor(() => {
        expect(sidebarButton).toHaveAttribute("aria-expanded", "false");
      });
      await act(async () => {
        await userEvent.click(sidebarButton);
      });
      await waitFor(() => {
        expect(sidebarNav).toHaveClass("open");
        expect(sidebarButton).toHaveAttribute("aria-expanded", "true");
      });
    });

    test("Sidebar section click opens and closes section", async () => {
      const parentSection = screen.getByText("mock-route-2");
      const childSection = screen.getByText("mock-route-2a");

      // child section is not visible to start
      expect(childSection).not.toBeVisible();

      // click parent section open. now child is visible.
      await act(async () => {
        await userEvent.click(parentSection);
      });
      await waitFor(() => {
        expect(childSection).toBeVisible();
      });

      // click parent section closed. now child is not visible.
      await act(async () => {
        await userEvent.click(parentSection);
      });
      await waitFor(() => {
        expect(childSection).not.toBeVisible();
      });
    });
  });
  describe("Test Sidebar aria-current property", () => {
    afterEach(() => {
      window.history.pushState({}, "", "/");
    });

    test("Link for the current page has aria-current", () => {
      window.history.pushState({}, "", "/mock/mock-route-1");
      render(sidebarComponent);
      const links = screen.getAllByRole("link", { hidden: true });
      const currentLinks = links.filter((link) =>
        link.hasAttribute("aria-current")
      );
      expect(currentLinks).toHaveLength(1);
      expect(currentLinks[0]).toHaveTextContent("mock-route-1");
      expect(currentLinks[0]).toHaveAttribute("aria-current", "true");
    });

    test("If no link matches the current page, no link has aria-current", () => {
      render(sidebarComponent);
      const links = screen.getAllByRole("link", { hidden: true });
      links.forEach((link) => {
        expect(link).not.toHaveAttribute("aria-current");
      });
    });
  });
  describe("Test Sidebar isHidden property", () => {
    test("If isHidden is true, Sidebar is invisible", () => {
      render(sidebarComponentHidden);
      expect(
        screen.getByText(mockMcparReportStore.report!.formTemplate.name)
      ).not.toBeVisible();
    });
  });

  testA11yAct(sidebarComponent);
});
